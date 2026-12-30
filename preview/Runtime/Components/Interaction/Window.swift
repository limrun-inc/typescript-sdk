import Foundation
import Graphics
import Layers

/// Holds everything on the screen and gives touches to it, like UIWindow.
@MainActor package final class Window {
    package static let shared = Window()
    package let layer = Layer()

    private struct Touch {
        var start: CGPoint, last: CGPoint, time: Double, velocity = CGSize.zero, farthest: CGFloat = 0
        /// What the finger landed on, the innermost first.
        var path: [Responder]
        var owner: Responder?, isSpent = false
        /// What a tap goes to, and everything that looks pressed until then.
        var button: Responder?, pressing: [Responder] = []
    }
    private var touch: Touch?
    private var lastTap = (time: -1.0, place: CGPoint.zero)
    private var waitingTap: Task<Void, Never>?
    private var hovered: [Responder] = []

    private func responders(at p: CGPoint) -> [Responder] { (layer.hit(p) ?? []).reversed().compactMap(\.reaction) }

    /// What a finger means that lands here. A finger is wide, so next to nothing it still means the nearest thing.
    /// Specs/Interaction/Touches.md has the distances.
    private func touched(at p: CGPoint) -> [Responder] {
        let here = responders(at: p)
        let isTaken = here.contains { r in
            r.recognizers.contains { $0.kind == .tap(count: 1) } || r.component.map { !($0 is ScrollView) } ?? false
        }
        if isTaken { return here }
        for distance in stride(from: 3.0, through: 15, by: 3) {
            for turn in stride(from: 0.0, to: 2 * .pi, by: .pi / 8) {
                let near = responders(at: CGPoint(x: p.x + cos(turn) * distance, y: p.y + sin(turn) * distance))
                if near.contains(where: { r in r.reach >= distance && !here.contains { $0 === r } }) { return near }
            }
        }
        return here
    }

    // MARK: Fingers

    package func touchBegan(_ p: CGPoint) {
        if touch != nil { touchCancelled() }
        let found = touched(at: p)
        // What says it comes first does, the outermost before what is in it.
        let path = found.filter { $0.rank == .first }.reversed() + found.filter { $0.rank != .first }
        touch = Touch(start: p, last: p, time: LayerClock.now, path: path)
        for r in path {
            if r.touched?() == true { touch?.isSpent = true }
            for g in r.recognizers {
                g.isActive = false
                g.back = r.layer?.screenMatrix.inverse ?? Matrix()
            }
        }
        for r in path {
            var takes = false
            for g in r.recognizers {
                switch g.kind {
                case .drag(0, _) where g.isReady():
                    g.isActive = true
                    takes = r.rank != .along
                    g.changed(drag(g))
                case .press(let seconds, _):
                    g.changed(drag(g))
                    g.hold = Task { @MainActor [weak self] in
                        try? await Task.sleep(for: .seconds(seconds))
                        guard !Task.isCancelled, let self, self.touch != nil else { return }
                        self.touch?.isSpent = true
                        self.touch?.pressing.forEach { $0.setPressed(false) }
                        g.ended(self.drag(g))
                        if g.takesFinger { self.own(r) }
                        // A drag that waited for this may need no distance to begin.
                        self.touchMoved(self.touch?.last ?? .zero)
                    }
                default: break
                }
            }
            if takes {
                own(r)
                break
            }
        }
        guard touch?.isSpent == false else { return }
        let button =
            path.firstIndex { $0.rank != .along && $0.recognizers.contains { $0.kind == .tap(count: 1) } }
            ?? path.firstIndex { $0.recognizers.contains { $0.kind == .tap(count: 1) } }
        touch?.button = button.map { path[$0] }
        touch?.pressing = path.prefix(through: button ?? path.count - 1).filter {
            $0.pressed != nil || $0.pressedLook != nil
        }
        touch?.pressing.forEach { $0.setPressed(true) }
    }

    package func touchMoved(_ p: CGPoint) {
        guard var t = touch else { return hover(p) }
        let now = LayerClock.now
        if now > t.time {
            let dt = max(0.004, now - t.time)
            // A little of the past keeps one uneven step from deciding the speed.
            func speed(_ old: CGFloat, _ d: CGFloat) -> CGFloat { old * 0.4 + d / dt * 0.6 }
            t.velocity = CGSize(
                width: speed(t.velocity.width, p.x - t.last.x), height: speed(t.velocity.height, p.y - t.last.y))
        }
        t.last = p
        t.time = now
        let (dx, dy) = (p.x - t.start.x, p.y - t.start.y)
        let distance = hypot(dx, dy)
        t.farthest = max(t.farthest, distance)
        touch = t
        for r in t.path where touch?.owner == nil || touch?.owner === r || r.rank == .along {
            for g in r.recognizers {
                switch g.kind {
                case .drag(let least, let direction):
                    if !g.isActive, distance >= least, g.isReady() {
                        let isAcross = abs(dx) > abs(dy)
                        if let direction, isAcross != (direction == .horizontal) { continue }
                        g.isActive = true
                        if r.rank != .along { own(r) }
                    }
                    if g.isActive { g.changed(drag(g)) }
                case .press(_, let most): if distance > most { g.hold?.cancel() }
                case .tap, .pinch, .turn: break
                }
            }
        }
        for r in touch?.pressing ?? [] where !mayTap(r) { r.setPressed(false) }
    }

    package func touchEnded(_ p: CGPoint) {
        let lastMove = touch?.time ?? 0
        touchMoved(p)
        // Holding still before letting go leaves no speed.
        if LayerClock.now - lastMove > 0.15 { touch?.velocity = .zero }
        guard let t = touch else { return }
        let taps = !t.isSpent && !(t.owner != nil && t.farthest > 4)
        let button = t.button.flatMap { mayTap($0) ? $0 : nil }
        let all = t.path.flatMap(\.recognizers)
        for g in all {
            g.hold?.cancel()
            if g.isActive { g.ended(drag(g)) }
            g.isActive = false
        }
        // One gesture may need what another one of the same sequence knows until all have ended.
        for g in all {
            if case .tap = g.kind { continue }
            g.reset()
        }
        t.pressing.forEach { $0.setPressed(false) }
        if taps { tap(t, button) }
        touch = nil
    }

    package func touchCancelled() {
        guard let t = touch else { return }
        t.pressing.forEach { $0.setPressed(false) }
        for r in t.path { cancel(r) }
        touch = nil
    }

    private func tap(_ t: Touch, _ button: Responder?) {
        let double = t.path.first { $0.recognizers.contains { $0.kind == .tap(count: 2) } }
        let isSecond =
            LayerClock.now - lastTap.time < 0.35 && hypot(t.last.x - lastTap.place.x, t.last.y - lastTap.place.y) < 30
        lastTap = (isSecond ? -1 : LayerClock.now, t.last)
        func fire(_ r: Responder, _ count: Int) {
            for g in r.recognizers where g.kind == .tap(count: count) { g.ended(drag(g)) }
        }
        if let double, isSecond, t.farthest < 20 {
            waitingTap?.cancel()
            return fire(double, 2)
        }
        for r in t.path where r.rank == .along && r !== button { fire(r, 1) }
        guard let button else { return }
        let isDoubleInside = double.map { d in
            t.path.firstIndex { $0 === d }! <= t.path.firstIndex { $0 === button }!
        }
        guard isDoubleInside == true else { return fire(button, 1) }
        // It might become a double tap.
        waitingTap = Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(250))
            if !Task.isCancelled { fire(button, 1) }
        }
    }

    /// Whether letting go now would still tap: iOS allows a finger to slip a little.
    private func mayTap(_ r: Responder) -> Bool {
        guard let t = touch, !t.isSpent, t.owner == nil || t.owner === r || t.farthest <= 4, let layer = r.layer,
            let back = layer.screenMatrix.inverse
        else { return false }
        if t.farthest <= 20 { return true }
        return CGRect(origin: .zero, size: layer.properties.frame.size).insetBy(dx: -20, dy: -20).contains(back(t.last))
    }

    private func own(_ r: Responder) {
        touch?.owner = r
        for other in touch?.path ?? [] where other !== r && other.rank != .along { cancel(other) }
    }
    private func cancel(_ r: Responder) {
        for g in r.recognizers {
            g.hold?.cancel()
            g.isActive = false
            if case .tap = g.kind { continue }
            g.reset()
        }
    }

    private func drag(_ g: Recognizer) -> Drag {
        guard let t = touch else { return Drag() }
        let size = CGFloat(g.back.size)
        return Drag(
            start: g.back(t.start), location: g.back(t.last),
            velocity: CGSize(width: t.velocity.width * size, height: t.velocity.height * size),
            screenStart: t.start, screenLocation: t.last, screenVelocity: t.velocity)
    }

    // MARK: Two fingers

    private struct Pinch {
        var start: (CGPoint, CGPoint), angle = 0.0, scale: CGFloat = 1
        var last: (angle: Double, time: Double)
        var angleSpeed = 0.0, scaleSpeed: CGFloat = 0
        /// What both fingers landed on that knows what to do with two.
        var responders: [Responder]

        static func distance(_ a: CGPoint, _ b: CGPoint) -> CGFloat { max(1, hypot(b.x - a.x, b.y - a.y)) }
        static func angle(_ a: CGPoint, _ b: CGPoint) -> Double { Double(atan2(b.y - a.y, b.x - a.x)) }
    }
    private var pinch: Pinch?

    /// Two fingers are down. If one was before, it no longer does anything on its own.
    package func pinchBegan(_ a: CGPoint, _ b: CGPoint) {
        touchCancelled()
        pinchCancelled()
        let other = responders(at: b)
        let both = responders(at: a).filter { r in
            other.contains { $0 === r } && r.recognizers.contains { $0.kind.isForTwoFingers }
        }
        let first = both.last { $0.rank == .first } ?? both.first { $0.rank != .along }
        let taking = both.filter { $0 === first || $0.rank == .along }
        for r in taking { for g in r.recognizers { g.back = r.layer?.screenMatrix.inverse ?? Matrix() } }
        pinch = Pinch(start: (a, b), last: (Pinch.angle(a, b), LayerClock.now), responders: taking)
    }
    package func pinchMoved(_ a: CGPoint, _ b: CGPoint) {
        guard var p = pinch else { return }
        let (angle, now) = (Pinch.angle(a, b), LayerClock.now)
        // From just under half a turn to just over it is a small step.
        let step = remainder(angle - p.last.angle, 2 * .pi)
        let scale = Pinch.distance(a, b) / Pinch.distance(p.start.0, p.start.1)
        if now > p.last.time {
            let seconds = max(0.004, now - p.last.time)
            p.angleSpeed = p.angleSpeed * 0.4 + step / seconds * 0.6
            p.scaleSpeed = p.scaleSpeed * 0.4 + (scale - p.scale) / seconds * 0.6
        }
        p.angle += step
        p.scale = scale
        p.last = (angle, now)
        pinch = p
        for g in p.responders.flatMap(\.recognizers) {
            switch g.kind {
            case .pinch(let least) where abs(p.scale - 1) >= least && g.isReady(): g.isActive = true
            case .turn(let least) where abs(p.angle) >= least && g.isReady(): g.isActive = true
            default: break
            }
            if g.isActive { g.changed(turned(g)) }
        }
    }
    package func pinchEnded() {
        let all = pinch?.responders.flatMap(\.recognizers).filter(\.kind.isForTwoFingers) ?? []
        for g in all {
            if g.isActive { g.ended(turned(g)) }
            g.isActive = false
        }
        for g in all { g.reset() }
        pinch = nil
    }
    package func pinchCancelled() {
        for r in pinch?.responders ?? [] { cancel(r) }
        pinch = nil
    }
    private func turned(_ g: Recognizer) -> Drag {
        guard let p = pinch else { return Drag() }
        let middle = CGPoint(x: (p.start.0.x + p.start.1.x) / 2, y: (p.start.0.y + p.start.1.y) / 2)
        var d = Drag(start: g.back(middle), location: g.back(middle), screenStart: middle, screenLocation: middle)
        (d.scale, d.angle, d.scaleSpeed, d.angleSpeed) = (p.scale, p.angle, p.scaleSpeed, p.angleSpeed)
        d.size = p.responders.first { $0.recognizers.contains { $0 === g } }?.layer?.properties.frame.size ?? .zero
        return d
    }

    /// The innermost thing at a point that takes what is dragged.
    func dropTarget(at p: CGPoint, for cargo: Any) -> Responder? {
        responders(at: p).first { $0.drop?.accepts(cargo) == true }
    }

    // MARK: Mouse

    package func scrolled(_ p: CGPoint, by d: CGSize) {
        let isAcross = abs(d.width) > abs(d.height)
        for r in responders(at: p) {
            guard let view = r.component as? ScrollView, view.canScroll(across: isAcross) else { continue }
            return view.wheel(isAcross ? d.width : d.height, across: isAcross)
        }
    }
    package func menuRequested(_ p: CGPoint) {
        touchCancelled()
        responders(at: p).first { $0.menuRequested != nil }?.menuRequested?()
    }
    package func hover(_ p: CGPoint?) {
        let now = p.map { responders(at: $0).filter { $0.hovered != nil } } ?? []
        for r in hovered where !now.contains(where: { $0 === r }) { r.hovered?(false) }
        for r in now where !hovered.contains(where: { $0 === r }) { r.hovered?(true) }
        hovered = now
    }
}
