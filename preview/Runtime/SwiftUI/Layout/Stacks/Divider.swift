final class DividerElement: LayoutElement {
    override func compute(_ p: Proposal) -> CGSize {
        env.f.axis == .horizontal
            ? CGSize(width: 1 / 3, height: p.height ?? 10) : CGSize(width: p.width ?? 10, height: 1 / 3)
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        var r = frame
        if env.f.axis == .horizontal { r.size.width = 0.5 } else { r.size.height = 0.5 }
        box(d, o, .fill(.rectangle, .color(Color.separator.rgba(env))), rect: r)
    }
}

public struct Divider: _Primitive {
    nonisolated public init() {}
    public func _build(_ c: _BuildContext) -> [LayoutElement] { [DividerElement(c)] }
}
