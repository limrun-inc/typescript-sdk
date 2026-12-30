import Foundation
import Graphics

/// A piece of the screen that lives for as long as it is shown. Setting its properties can animate them.
@MainActor package final class Layer {
    package private(set) var properties = LayerProperties() { didSet { stir() } }
    package private(set) var sublayers: [Layer] = [] { didSet { stir() } }
    package private(set) weak var superlayer: Layer?
    /// Shows only the parts of the layer where this one is opaque. Its frame is in the layer's own coordinates.
    package var mask: Layer? {
        didSet {
            stir()
            LayerClock.needsDisplay = true
        }
    }
    /// Called for every frame while the layer is on the screen. Return whether more is to come.
    package var onFrame: ((Double) -> Motion)? {
        didSet {
            guard onFrame != nil else { return }
            stir()
            LayerClock.needsDisplay = true
        }
    }
    /// What people call this layer, for tests and debugging.
    package var name = ""
    /// What handles touches here.
    package var responder: AnyObject?
    package var touchability = Touchability.normal { didSet { stir() } }

    /// Where the renderer last drew this layer.
    struct Spot {
        var matrix: Matrix, size: CGSize, textScale: CGFloat

        /// Springs come to rest slowly. The last bit of that cannot be seen.
        func isClose(to o: Spot) -> Bool {
            func near(_ a: Double, _ b: Double, _ limit: Double) -> Bool { abs(a - b) < limit }
            let (m, n) = (matrix, o.matrix)
            return near(m.x, n.x, 0.015) && near(m.y, n.y, 0.015) && near(m.a, n.a, 1e-5) && near(m.b, n.b, 1e-5)
                && near(m.c, n.c, 1e-5) && near(m.d, n.d, 1e-5) && near(size.width, o.size.width, 0.015)
                && near(size.height, o.size.height, 0.015) && near(textScale, o.textScale, 1e-5)
        }
    }
    var spot: Spot?

    /// One running change. Each kind of property moves on its own, so that a new move keeps an old fade.
    private struct Change {
        var kind: Kind, from: LayerProperties, start: Double, timing: Timing
    }
    private enum Kind: CaseIterable { case frame, opacity, transform, contents, clip, shadow, filters, scroll }
    private var changes: [Change] = []
    private var leaving: [Layer] = [] { didSet { stir() } }

    /// Everything that this layer and those in it could touch, in the coordinates of the layer around it. Known only
    /// while nothing in it moves, and then every walk over the layers can pass by what is somewhere else.
    package private(set) var rest: CGRect?
    /// Forgets `rest`, here and in every layer around. Where it is forgotten already, it is so further out too.
    private func stir() {
        var layer: Layer? = self
        while let l = layer, l.rest != nil {
            l.rest = nil
            layer = l.superlayer
        }
    }
    private func settle() {
        guard mask == nil else { return }
        let box = CGRect(origin: .zero, size: properties.frame.size)
        var area = properties.contents.extent(in: box)
        if case .within(_, let touched) = touchability { area = area.union(touched) }
        if properties.clip == nil {
            var inner: CGRect?
            for l in sublayers {
                guard let rest = l.rest else { return }
                inner = inner.map { $0.union(rest) } ?? rest
            }
            if let inner { area = area.union(inner.offsetBy(dx: -properties.scroll.x, dy: -properties.scroll.y)) }
        } else if sublayers.contains(where: { $0.rest == nil }) {
            return
        }
        area = area.union(box)
        if let shadow = properties.shadow {
            area = area.union(
                area.offsetBy(dx: shadow.offset.width, dy: shadow.offset.height)
                    .insetBy(dx: -shadow.blur * 3, dy: -shadow.blur * 3))
        }
        for f in properties.filters { area = area.insetBy(dx: -f.reach.width, dy: -f.reach.height) }
        let matrix = properties.matrix
        // What is turned towards the viewer can reach anywhere.
        rest =
            matrix.gx == 0 && matrix.gy == 0 ? matrix(area) : CGRect(x: -1e6, y: -1e6, width: 2e6, height: 2e6)
    }

    package init() {}

    /// A picture of the layer and of what is in it, as they look right now.
    package func copy() -> Layer {
        let new = Layer()
        new.properties = presentation
        new.mask = mask?.copy()
        new.setSublayers(shown.map { $0.copy() })
        return new
    }

    // MARK: Properties

    package func set(_ new: LayerProperties, _ timing: Timing? = nil) {
        guard new != properties else { return }
        let old = properties
        if old.isHidden, timing != nil { changes = [] }
        let shown = changes.isEmpty ? old : presentation
        properties = new
        LayerClock.needsDisplay = true
        for kind in Kind.allCases where Self.differs(old, new, kind) {
            changes.removeAll { $0.kind == kind }
            if let timing, Self.differs(shown, new, kind) {
                changes.append(Change(kind: kind, from: shown, start: LayerClock.now, timing: timing))
            }
        }
    }
    package func update(_ timing: Timing? = nil, _ change: (inout LayerProperties) -> Void) {
        var new = properties
        change(&new)
        set(new, timing)
    }

    private static func differs(_ a: LayerProperties, _ b: LayerProperties, _ kind: Kind) -> Bool {
        switch kind {
        case .frame: a.frame != b.frame
        case .opacity: a.opacity != b.opacity
        case .transform: a.transform != b.transform
        case .contents: a.contents != b.contents
        case .clip: a.clip != b.clip
        case .shadow: a.shadow != b.shadow
        case .filters: a.filters != b.filters
        case .scroll: a.scroll != b.scroll
        }
    }

    package var isMoving: Bool { !changes.isEmpty }
    package var movesForever: Bool { isMoving && changes.allSatisfy { $0.timing.total == .infinity } }

    /// The properties as they look right now.
    package var presentation: LayerProperties {
        var p = properties
        // What is about to be hidden stays until it has moved away.
        if !changes.isEmpty { p.isHidden = false }
        for c in changes {
            let t = c.timing.progress(at: LayerClock.now - c.start)
            switch c.kind {
            case .frame:
                p.frame = c.from.frame.blended(to: properties.frame, t)
                p.frame.size.width = max(0, p.frame.width)
                p.frame.size.height = max(0, p.frame.height)
            case .opacity: p.opacity = min(1, max(0, c.from.opacity.blended(to: properties.opacity, t)))
            case .transform: p.transform = c.from.transform.blended(to: properties.transform, t)
            case .contents: p.contents = c.from.contents.blended(to: properties.contents, t)
            case .clip:
                if let a = c.from.clip, let b = properties.clip { p.clip = a.blended(to: b, t) }
            case .shadow:
                let (a, b) = (c.from.shadow ?? properties.shadow, properties.shadow ?? c.from.shadow)
                if var s = b, let a {
                    s.color = (c.from.shadow?.color ?? s.color.faded(0)).blended(
                        to: properties.shadow?.color ?? s.color.faded(0), t)
                    s.blur = max(0, a.blur.blended(to: s.blur, t))
                    s.offset = a.offset.blended(to: s.offset, t)
                    p.shadow = s
                }
            case .filters: p.filters = c.from.filters.blended(to: properties.filters, t)
            case .scroll: p.scroll = c.from.scroll.blended(to: properties.scroll, t)
            }
        }
        return p
    }

    /// Whether this layer or one in it shows what lies behind it.
    var holdsMaterial: Bool {
        if case .material = properties.contents { return true }
        return shown.contains(where: \.holdsMaterial)
    }

    /// Ends what has run its time and calls `onFrame`. Returns how much here still moves.
    func tick() -> Motion {
        if rest != nil { return .still }
        var moves = Motion.still
        if let onFrame {
            moves = onFrame(LayerClock.now)
            if moves == .still { self.onFrame = nil }
        }
        if !changes.isEmpty {
            LayerClock.needsDisplay = true
            changes.removeAll { LayerClock.isPast($0.start + $0.timing.total) }
            moves = max(
                moves, changes.contains { $0.timing.total < .infinity } ? .moves : changes.isEmpty ? .moves : .idle)
        }
        for l in sublayers { moves = max(moves, l.tick()) }
        if !leaving.isEmpty {
            for l in leaving where l.isMoving { _ = l.tick() }
            leaving.removeAll { !$0.isMoving }
            moves = .moves
        }
        if let mask { moves = max(moves, mask.tick()) }
        if moves == .still { settle() }
        return moves
    }

    // MARK: Tree

    /// The sublayers and those that are on their way out, from back to front.
    package var shown: [Layer] {
        leaving.isEmpty ? sublayers : leaving.filter { !$0.isAbove } + sublayers + leaving.filter(\.isAbove)
    }
    private var isAbove = false

    package func setSublayers(_ new: [Layer]) {
        guard new.count != sublayers.count || zip(new, sublayers).contains(where: { $0 !== $1 }) else { return }
        for l in new {
            if let other = l.superlayer, other !== self { other.sublayers.removeAll { $0 === l } }
            l.superlayer = self
            leaving.removeAll { $0 === l }
        }
        let kept = Set(new.map(ObjectIdentifier.init))
        for l in sublayers where !kept.contains(ObjectIdentifier(l)) && l.superlayer === self { l.superlayer = nil }
        sublayers = new
        LayerClock.needsDisplay = true
    }
    package func add(_ layer: Layer) { setSublayers(sublayers.filter { $0 !== layer } + [layer]) }

    /// Animates a sublayer to how it leaves, then drops it.
    package func remove(_ layer: Layer, leavingAs last: LayerProperties? = nil, _ timing: Timing? = nil) {
        guard let i = sublayers.firstIndex(where: { $0 === layer }) else { return }
        layer.isAbove = i > 0
        setSublayers(sublayers.filter { $0 !== layer })
        guard let last, let timing else { return }
        layer.set(last, timing)
        if layer.isMoving {
            layer.superlayer = self
            leaving.append(layer)
        }
    }
    package var isLeaving: Bool { superlayer.map { up in up.leaving.contains { $0 === self } } ?? false }
}

/// How much something moves: not at all, forever like a spinner, or on its way to an end.
package enum Motion: Int, Comparable, Sendable {
    case still, idle, moves
    package static func < (a: Self, b: Self) -> Bool { a.rawValue < b.rawValue }
}

/// The time that all animations share.
@MainActor package enum LayerClock {
    /// Seconds since the page opened. The page sets it before every frame.
    package static var now = 0.0
    package static var needsDisplay = true
    /// Whether a time has come. Rounding errors do not make it a frame late.
    package static func isPast(_ time: Double) -> Bool { now > time - 1e-6 }
}
