public struct Glass: Sendable, Equatable {
    enum Kind { case regular, clear, identity }
    var kind = Kind.regular, t: Color?, isInteractive = false
    public static let regular = Glass(), clear = Glass(kind: .clear), identity = Glass(kind: .identity)
    public func tint(_ c: Color?) -> Glass {
        var g = self
        g.t = c
        return g
    }
    public func interactive(_ on: Bool = true) -> Glass {
        var g = self
        g.isInteractive = on
        return g
    }

    @MainActor func surface(_ e: EnvironmentValues) -> Layers.Glass? {
        switch kind {
        case .regular: SystemGlass.regular(Appearance(e), tint: t?.rgba(e))
        case .clear: SystemGlass.clear(Appearance(e), tint: t?.rgba(e))
        case .identity: nil
        }
    }
}

/// Puts glass behind a view.
final class GlassElement: LayoutElement {
    let glass: Glass, shape: any Shape
    init(_ c: _BuildContext, _ e: LayoutElement, _ glass: Glass, _ shape: any Shape) {
        self.glass = glass
        self.shape = shape
        super.init(c)
        adopt(e)
    }
    override func edge(_ top: Bool) -> EdgeKind { only(top) }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        guard let surface = glass.surface(env) else { return super.emit(d, o) }
        let n = box(d, o)
        let (silhouette, area) = shape.silhouette(frame.size)
        if let group = env[GlassGroupKey.self] {
            group.add(
                .init(
                    frame: area.offsetBy(dx: frame.minX, dy: frame.minY), shape: silhouette, glass: surface,
                    hasShadow: glass.kind != .clear))
        } else {
            let back = box(
                n, frame.origin, .material(silhouette, .glass(surface)), slot: 1,
                rect: area.offsetBy(dx: frame.minX, dy: frame.minY))
            back.look.shadow = glass.kind == .clear ? nil : SystemGlass.shadow
        }
        if glass.isInteractive {
            n.pressedLook = { $0.transform.scale = CGSize(width: 1.06, height: 1.06) }
            n.react = { $0.pressed = { _ in } }
        }
        emitKids(n, frame.origin)
    }
}

/// The glass in one container. Pieces that come closer than the spacing flow into each other.
struct GlassGroupKey: EnvironmentKey { static var defaultValue: GlassGroup? { nil } }

@MainActor final class GlassGroup {
    struct Piece { var frame: CGRect, shape: Silhouette, glass: Layers.Glass, hasShadow: Bool }
    private(set) var pieces: [Piece] = []
    func add(_ p: Piece) { pieces.append(p) }
}

final class GlassGroupElement: LayoutElement {
    let group: GlassGroup, spacing: CGFloat
    init(_ c: _BuildContext, _ group: GlassGroup, _ spacing: CGFloat, _ kid: LayoutElement) {
        self.group = group
        self.spacing = spacing
        super.init(c)
        adopt(kid)
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        // The glass lies behind everything in the container, and only what is in it knows where.
        let n = box(d, o)
        let back = box(n, frame.origin, slot: 1)
        emitKids(n, frame.origin)
        for (i, piece) in group.pieces.enumerated() {
            let earlier = group.pieces.prefix(i)
            // One layer draws all pieces of the same glass.
            if earlier.contains(where: { $0.glass == piece.glass }) { continue }
            var glass = piece.glass
            glass.spacing = spacing
            glass.merged = group.pieces.dropFirst(i + 1).filter { $0.glass == piece.glass }.map {
                var corners = Corners(min($0.frame.width, $0.frame.height) / 2)
                if case .rounded(let c, _) = $0.shape { corners = c }
                return .init(frame: $0.frame.offsetBy(dx: -piece.frame.minX, dy: -piece.frame.minY), corners: corners)
            }
            let layer = LayerSpec(extra(i), piece.frame.offsetBy(dx: -frame.minX, dy: -frame.minY))
            layer.look.contents = .material(piece.shape, .glass(glass))
            layer.look.shadow = piece.hasShadow ? SystemGlass.shadow : nil
            layer.timing = env.f.animation?.timing
            back.add(layer)
        }
    }
}

public struct GlassEffectContainer<Content: View>: _Primitive {
    let spacing: CGFloat, c: Content
    public init(spacing: CGFloat? = nil, @ViewBuilder content: () -> Content) {
        self.spacing = spacing ?? 0
        c = content()
    }
    public func _build(_ x: _BuildContext) -> [LayoutElement] {
        let group = GlassGroup()
        return [GlassGroupElement(x, group, spacing, x.one(c) { $0[GlassGroupKey.self] = group })]
    }
}
