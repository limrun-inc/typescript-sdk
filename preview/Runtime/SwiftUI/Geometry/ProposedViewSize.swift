public struct ProposedViewSize: Hashable, Sendable {
    public var width, height: CGFloat?
    public init(width: CGFloat?, height: CGFloat?) {
        self.width = width
        self.height = height
    }
    public init(_ s: CGSize) {
        width = s.width
        height = s.height
    }
    public static let zero = ProposedViewSize(width: 0, height: 0),
        infinity = ProposedViewSize(width: .infinity, height: .infinity),
        unspecified = ProposedViewSize(width: nil, height: nil)
    public func replacingUnspecifiedDimensions(by s: CGSize = CGSize(width: 10, height: 10)) -> CGSize {
        CGSize(width: width ?? s.width, height: height ?? s.height)
    }
}

typealias Proposal = ProposedViewSize
