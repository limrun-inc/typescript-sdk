struct DerivedShape<S: Shape>: Shape {
    var s: S
    let f: @Sendable (Path, CGRect) -> Path
    func path(in r: CGRect) -> Path { f(s.path(in: r), r) }
    func sizeThatFits(_ p: ProposedViewSize) -> CGSize { s.sizeThatFits(p) }
    var animatableData: S.AnimatableData {
        get { s.animatableData }
        set { s.animatableData = newValue }
    }
}

/// A shape cut to part of its outline, drawn with a dash so it can animate.
public struct TrimmedShape<S: Shape>: Shape {
    var s: S
    let a: CGFloat, b: CGFloat
    public func path(in r: CGRect) -> Path { s.path(in: r) }
    public func sizeThatFits(_ p: ProposedViewSize) -> CGSize { s.sizeThatFits(p) }
    public var animatableData: S.AnimatableData {
        get { s.animatableData }
        set { s.animatableData = newValue }
    }
}

protocol Trimmed {
    var a: CGFloat { get }
    var b: CGFloat { get }
}

extension TrimmedShape: Trimmed {}

extension DerivedShape: Trimmed {
    var a: CGFloat { (s as? any Trimmed)?.a ?? 0 }
    var b: CGFloat { (s as? any Trimmed)?.b ?? 1 }
}
