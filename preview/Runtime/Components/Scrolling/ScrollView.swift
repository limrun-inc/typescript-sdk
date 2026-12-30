import Foundation
import Graphics
import Layers

/// Like UIScrollView.
@MainActor package final class ScrollView: Component {
    package var contentSize = CGSize.zero, isEnabled = true
    package var scrollsAcross = false, scrollsDown = true
    /// Stops at multiples of its size.
    package var isPaging = false
    /// Chooses where content comes to rest, from where it would, its speed in points per second and where it was.
    package var target: ((_ rest: CGPoint, _ speed: CGPoint, _ from: CGPoint) -> CGPoint)?
    /// Room around the content that it can be scrolled into.
    package var insets: (top: CGFloat, left: CGFloat, bottom: CGFloat, right: CGFloat) = (0, 0, 0, 0)
    /// Whether an app may only ask for places where content fills the view.
    package var keepsInBounds = true
    /// Whether a finger can pull content past its ends.
    package var bounces = true
    /// What two fingers do.
    package var pinch: Recognizer?
    /// Whether content is cut off at the edges.
    package var clipsContent = true
    /// Bounces even when everything fits.
    package var alwaysBounces = true
    /// Keeps the indicators out of the way of bars.
    package var indicatorInsets: (top: CGFloat, bottom: CGFloat) = (0, 0), showsIndicators = true
    package var scrolled: (CGPoint) -> Void = { _ in }, stopped: (CGPoint) -> Void = { _ in }
    /// Called when content was pulled far enough. `endRefreshing` lets it go back.
    package var refresh: (() -> Void)?
    /// Which part of the content shows first, and which one stays when a size changes: 0 is the start and 1 the end.
    package var anchors: (start: CGPoint?, change: CGPoint?) = (nil, nil)
    /// Whether scrolling takes the caret out of a field.
    package var endsEditing = false
    package private(set) var offset = CGPoint.zero
    package private(set) var isRefreshing = false

    package enum Phase { case idle, tracking, interacting, decelerating, animating }
    package private(set) var phase = Phase.idle
    /// Hears the old phase, the new one and the speed, in points per second.
    package var phaseChanged: (Phase, Phase, CGPoint) -> Void = { _, _, _ in }
    private func enter(_ new: Phase, speed: CGPoint = .zero) {
        guard new != phase else { return }
        let old = phase
        phase = new
        phaseChanged(old, new, speed)
    }

    private let inside = Layer(), indicator = Layer(), spinner = ActivityIndicator()
    private var start: CGPoint?, across: ScrollMotion?, down: ScrollMotion?, pulled: CGFloat = 0
    /// How far it could scroll at the last layout. Nil before the first one.
    private var lastLimit: CGPoint?
    private var fades = 0.0, wheelStopped: Task<Void, Never>?

    override package init() {
        super.init()
        layer.setSublayers([inside, indicator])
        indicator.touchability = .off
        indicator.update { $0.opacity = 0 }
        responder.touched = { [weak self] in
            guard let self, across != nil || down != nil else { return false }
            across = nil
            down = nil
            enter(.tracking)
            return true
        }
    }
    override package func host(_ index: Int) -> Layer { inside }

    private var limit: CGPoint {
        CGPoint(
            x: max(-insets.left, contentSize.width + insets.right - size.width),
            y: max(-insets.top, contentSize.height + insets.bottom - size.height))
    }
    private var top: CGFloat { -insets.top - (isRefreshing ? 60 : 0) }
    package func canScroll(across isAcross: Bool) -> Bool {
        isEnabled
            && (isAcross
                ? scrollsAcross && limit.x > -insets.left : scrollsDown && (limit.y > -insets.top || refresh != nil))
    }

    override package func layout(_ timing: Timing?) {
        layer.update { $0.clip = clipsContent ? .rectangle : nil }
        layer.touchability = .solid
        inside.update(timing) { $0.frame = CGRect(origin: .zero, size: size) }
        if keepsInBounds, start == nil, across == nil, down == nil {
            let kept = anchored() ?? CGPoint(x: min(offset.x, limit.x), y: max(top, min(offset.y, limit.y)))
            if kept != offset { move(to: kept) }
        }
        lastLimit = limit
        var recognizers: [Recognizer] = []
        if isEnabled {
            if scrollsDown { recognizers.append(pan(.vertical)) }
            if scrollsAcross { recognizers.append(pan(.horizontal)) }
            if let pinch { recognizers.append(pinch) }
        }
        responder.setRecognizers(recognizers)
        if isRefreshing { showSpinner() }
    }

    /// Where an anchor puts it, unless it was scrolled away from there.
    private func anchored() -> CGPoint? {
        guard let anchor = lastLimit == nil ? anchors.start : anchors.change, lastLimit != limit else { return nil }
        if let last = lastLimit,
            abs(offset.x - last.x * anchor.x) > 0.5 || abs(offset.y - last.y * anchor.y) > 0.5
        {
            return nil
        }
        return CGPoint(x: limit.x * anchor.x, y: limit.y * anchor.y)
    }

    // MARK: Moving

    private func move(to new: CGPoint, _ timing: Timing? = nil) {
        guard new != offset else { return }
        offset = new
        inside.update(timing) { $0.scroll = new }
        showIndicator()
        scrolled(new)
        if refresh != nil { showSpinner() }
    }

    private func pan(_ direction: Recognizer.Direction) -> Recognizer {
        let isAcross = direction == .horizontal
        return Recognizer(
            .drag(distance: 8, direction),
            changed: { [weak self] d in
                guard let self else { return }
                if start == nil {
                    if endsEditing { TextInput.edited?.blur() }
                    start = CGPoint(x: offset.x + d.translation.width, y: offset.y + d.translation.height)
                    enter(.interacting)
                }
                var new = offset
                if isAcross {
                    new.x = follow(start!.x - d.translation.width, -insets.left, limit.x, size.width)
                } else {
                    new.y = follow(start!.y - d.translation.height, top, limit.y, size.height)
                }
                move(to: new)
                if new.y < -insets.top - 105 { beginRefreshing() }
            },
            ended: { [weak self] d in
                self?.letGo(isAcross, Double(isAcross ? -d.velocity.width : -d.velocity.height))
            },
            reset: { [weak self] in
                self?.start = nil
                if self?.phase == .tracking { self?.enter(.idle) }
            })
    }
    private func follow(_ x: CGFloat, _ low: CGFloat, _ high: CGFloat, _ size: CGFloat) -> CGFloat {
        if !alwaysBounces, high <= low { return low }
        if !bounces { return min(max(low, x), high) }
        if x < low { return low + ScrollMotion.stretched(x - low, over: size) }
        if x > high { return high + ScrollMotion.stretched(x - high, over: size) }
        return x
    }

    private func letGo(_ isAcross: Bool, _ speed: Double) {
        let now = LayerClock.now
        let (at, low, high) = isAcross ? (offset.x, -insets.left, limit.x) : (offset.y, top, limit.y)
        var motion = ScrollMotion(at: at, speed: speed, within: low...max(low, high), start: now)
        if isPaging {
            let page = max(1, isAcross ? size.width : size.height)
            let from = ((isAcross ? start?.x : start?.y) ?? at) / page
            var target = (motion.rest / page).rounded()
            target = min(max(target, from.rounded() - 1), from.rounded() + 1)
            motion = ScrollMotion(
                from: at, speed: speed, to: min(max(low, target * page), max(low, high)), start: now)
        }
        if let target, low <= at, at <= high {
            let from = start ?? offset
            let velocity = CGPoint(x: isAcross ? speed : 0, y: isAcross ? 0 : speed)
            var rest = offset
            if isAcross { rest.x = motion.rest } else { rest.y = motion.rest }
            let chosen = target(rest, velocity, from)
            let to = min(max(low, isAcross ? chosen.x : chosen.y), max(low, high))
            if keepsInBounds || abs(to - motion.rest) > 0.5 {
                motion = ScrollMotion(from: at, speed: speed, to: to, start: now)
            }
        }
        start = nil
        if isAcross { across = motion } else { down = motion }
        enter(.decelerating, speed: CGPoint(x: isAcross ? speed : 0, y: isAcross ? 0 : speed))
        run()
    }

    private func run() {
        layer.onFrame = { [weak self] now in
            guard let self else { return .still }
            guard across != nil || down != nil else { return fade(now) }
            var new = offset
            if let across { new.x = across.offset(at: now) }
            if let down { new.y = down.offset(at: now) }
            if !bounces {
                new = CGPoint(
                    x: min(max(-insets.left, new.x), limit.x), y: min(max(top, new.y), limit.y))
            }
            if across.map({ LayerClock.isPast($0.end) }) == true { across = nil }
            if down.map({ LayerClock.isPast($0.end) }) == true { down = nil }
            move(to: new)
            if across == nil, down == nil {
                stopped(offset)
                enter(.idle)
            }
            return .moves
        }
    }

    package func scroll(to place: CGPoint, isAnimated: Bool) {
        let to =
            keepsInBounds
            ? CGPoint(x: min(max(-insets.left, place.x), limit.x), y: min(max(top, place.y), limit.y)) : place
        (across, down) = (nil, nil)
        guard isAnimated else {
            move(to: to)
            return enter(.idle)
        }
        if abs(to.x - offset.x) > 0.5 { across = ScrollMotion(gliding: offset.x, to: to.x, start: LayerClock.now) }
        if abs(to.y - offset.y) > 0.5 { down = ScrollMotion(gliding: offset.y, to: to.y, start: LayerClock.now) }
        guard across != nil || down != nil else { return }
        enter(.animating)
        run()
    }

    /// Moves together with something else.
    package func scroll(to place: CGPoint, timing: Timing?) {
        (across, down) = (nil, nil)
        move(to: place, timing)
    }

    /// Shows the indicator for a moment.
    package func flashIndicator() { showIndicator() }

    /// Scrolls until a layer inside can be seen. `anchor` is where it should end up, from 0, the top, to 1.
    package func reveal(_ target: Layer, anchor: CGFloat?, isAnimated: Bool) {
        var r = CGRect(origin: .zero, size: target.properties.frame.size)
        var at: Layer? = target
        while let l = at, l !== inside {
            r = r.offsetBy(dx: l.properties.frame.minX, dy: l.properties.frame.minY)
            at = l.superlayer
        }
        guard at != nil else { return }
        let (low, high) = (offset.y + indicatorInsets.top, offset.y + size.height - indicatorInsets.bottom)
        var to = offset
        if let anchor {
            to.y += r.minY + r.height * anchor - (low + (high - low) * anchor)
        } else if r.minY < low {
            to.y += r.minY - low
        } else if r.maxY > high {
            to.y += r.maxY - high
        }
        if scrollsAcross {
            if let anchor {
                to.x = r.midX - size.width * (scrollsDown ? 0.5 : anchor) - r.width * (0.5 - anchor)
            } else if r.minX < offset.x {
                to.x = r.minX
            } else if r.maxX > offset.x + size.width {
                to.x = r.maxX - size.width
            }
        }
        scroll(to: to, isAnimated: isAnimated)
    }

    /// The scroll view around a layer.
    package static func around(_ layer: Layer) -> ScrollView? {
        var at = layer.superlayer
        while let l = at {
            if let view = l.reaction?.component as? ScrollView { return view }
            at = l.superlayer
        }
        return nil
    }

    func wheel(_ distance: CGFloat, across isAcross: Bool) {
        (across, down) = (nil, nil)
        var new = offset
        if isAcross {
            new.x = min(max(-insets.left, offset.x + distance), limit.x)
        } else {
            new.y = min(max(top, offset.y + distance), limit.y)
        }
        pulled = !isAcross && offset.y <= -insets.top ? max(0, pulled - distance) : 0
        if pulled > 160 {
            pulled = 0
            beginRefreshing()
        }
        enter(.interacting)
        move(to: new)
        wheelStopped?.cancel()
        wheelStopped = Task { @MainActor [weak self] in
            try? await Task.sleep(for: .milliseconds(120))
            guard !Task.isCancelled, let self else { return }
            if isPaging || target != nil { return letGo(isAcross, 0) }
            stopped(offset)
            enter(.idle)
        }
    }

    // MARK: Refreshing

    private func beginRefreshing() {
        guard let refresh, !isRefreshing else { return }
        isRefreshing = true
        if start == nil {
            down = ScrollMotion(from: offset.y, speed: 0, to: top, start: LayerClock.now)
            run()
        } else {
            start?.y += 60
        }
        refresh()
    }
    package func endRefreshing() {
        guard isRefreshing else { return }
        isRefreshing = false
        if offset.y < top, start == nil {
            down = ScrollMotion(from: offset.y, speed: 0, to: top, start: LayerClock.now)
            run()
        }
    }
    private func showSpinner() {
        let pulled = -insets.top - offset.y
        let shown = pulled > 8 || isRefreshing
        if shown, spinner.layer.superlayer == nil {
            layer.setSublayers([inside, spinner.layer, indicator])
        } else if !shown, spinner.layer.superlayer != nil {
            layer.setSublayers([inside, indicator])
        }
        guard shown else { return }
        spinner.layer.update {
            $0.frame = CGRect(x: size.width / 2 - 12, y: indicatorInsets.top + pulled - 42, width: 24, height: 24)
            $0.opacity = isRefreshing ? 1 : min(1, Double(pulled - 8) / 90)
        }
        spinner.layout(nil)
    }

    // MARK: Indicator

    private func showIndicator() {
        guard showsIndicators, !isPaging, scrollsDown, size.height > 0, limit.y > -insets.top else { return }
        let room = size.height - indicatorInsets.top - indicatorInsets.bottom - 6
        let past = max(0, -insets.top - offset.y, offset.y - limit.y)
        let length = max(8, max(36, room * size.height / max(1, contentSize.height)) - past)
        let share = min(1, max(0, (offset.y + insets.top) / (limit.y + insets.top)))
        indicator.update {
            $0.frame = CGRect(
                x: size.width - 6, y: indicatorInsets.top + 3 + (room - length) * share, width: 3, height: length)
            $0.contents = .fill(.capsule, .color(appearance.isDark ? RGBA(1, 1, 1, 0.35) : RGBA(0, 0, 0, 0.35)))
            $0.opacity = 1
        }
        fades = LayerClock.now + 0.6
        if layer.onFrame == nil { run() }
    }
    private func fade(_ now: Double) -> Motion {
        if start != nil || !LayerClock.isPast(fades) { return .moves }
        indicator.update(.easeOut(0.3)) { $0.opacity = 0 }
        return .still
    }
}
