extension AttributedString {
    /// The distance from one line of text to the next.
    public struct LineHeight: Hashable, Sendable {
        enum Kind: Hashable, Sendable { case exact(CGFloat), multiple(CGFloat), leading(CGFloat) }
        let kind: Kind
        public static func exact(points: CGFloat) -> Self { Self(kind: .exact(points)) }
        public static func multiple(factor: CGFloat) -> Self { Self(kind: .multiple(factor)) }
        public static func leading(increase: CGFloat) -> Self { Self(kind: .leading(increase)) }
    }
}
