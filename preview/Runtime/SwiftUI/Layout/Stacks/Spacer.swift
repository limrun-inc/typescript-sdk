final class SpacerElement: LayoutElement {
    let min: CGFloat
    init(_ c: _BuildContext, _ m: CGFloat?) {
        min = m ?? 8
        super.init(c)
        traits.spacer = true
    }
    override func compute(_ p: Proposal) -> CGSize {
        let w = Swift.max(min, p.width ?? min)
        let h = Swift.max(min, p.height ?? min)
        switch env.f.axis {
        case .horizontal: return CGSize(width: w, height: 0)
        case .vertical: return CGSize(width: 0, height: h)
        case nil: return CGSize(width: w, height: h)
        }
    }
}

public struct Spacer: _Primitive {
    let m: CGFloat?
    nonisolated public init(minLength: CGFloat? = nil) { m = minLength }
    public func _build(_ c: _BuildContext) -> [LayoutElement] { [SpacerElement(c, m)] }
}
