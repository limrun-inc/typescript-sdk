public struct EdgeInsets: Equatable, Sendable {
    public var top, leading, bottom, trailing: CGFloat
    public init(top: CGFloat, leading: CGFloat, bottom: CGFloat, trailing: CGFloat) {
        self.top = top
        self.leading = leading
        self.bottom = bottom
        self.trailing = trailing
    }
    public init() { self.init(top: 0, leading: 0, bottom: 0, trailing: 0) }
    var w: CGFloat { leading + trailing }
    var h: CGFloat { top + bottom }
}

@frozen public enum Edge: Int8, CaseIterable, Sendable, Hashable {
    case top, leading, bottom, trailing
    public struct Set: OptionSet, Sendable {
        public let rawValue: Int8
        public init(rawValue: Int8) { self.rawValue = rawValue }
        public init(_ e: Edge) { rawValue = 1 << e.rawValue }
        public static let top = Set(.top), leading = Set(.leading), bottom = Set(.bottom), trailing = Set(.trailing)
        public static let horizontal: Set = [.leading, .trailing], vertical: Set = [.top, .bottom]
        public static let all: Set = [.horizontal, .vertical]
    }
}

extension Edge.Set {
    func insets(_ v: CGFloat) -> EdgeInsets {
        EdgeInsets(
            top: contains(.top) ? v : 0, leading: contains(.leading) ? v : 0, bottom: contains(.bottom) ? v : 0,
            trailing: contains(.trailing) ? v : 0)
    }
}

@frozen public enum HorizontalEdge: Int8, CaseIterable, Sendable, Hashable {
    case leading, trailing
    public struct Set: OptionSet, Sendable {
        public let rawValue: Int8
        public init(rawValue: Int8) { self.rawValue = rawValue }
        public static let leading = Set(rawValue: 1), trailing = Set(rawValue: 2), all = Set(rawValue: 3)
    }
}

@frozen public enum VerticalEdge: Int8, CaseIterable, Sendable, Hashable {
    case top, bottom
    public struct Set: OptionSet, Sendable {
        public let rawValue: Int8
        public init(rawValue: Int8) { self.rawValue = rawValue }
        public static let top = Set(rawValue: 1), bottom = Set(rawValue: 2), all = Set(rawValue: 3)
    }
}

@frozen public enum Axis: Int8, CaseIterable, Sendable, Hashable, CustomStringConvertible {
    case horizontal, vertical
    public var description: String { self == .horizontal ? "horizontal" : "vertical" }
    public struct Set: OptionSet, Sendable {
        public let rawValue: Int8
        public init(rawValue: Int8) { self.rawValue = rawValue }
        public static let horizontal = Set(rawValue: 1), vertical = Set(rawValue: 2)
    }
}

public enum LayoutDirection: Hashable, CaseIterable, Sendable { case leftToRight, rightToLeft }
