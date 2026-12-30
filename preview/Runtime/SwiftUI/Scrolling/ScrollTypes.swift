public enum ScrollIndicatorVisibility: Sendable { case automatic, visible, hidden, never }

public struct ScrollBounceBehavior: Equatable, Sendable {
    let isBySize: Bool
    public static let automatic = Self(isBySize: false), always = Self(isBySize: false),
        basedOnSize = Self(isBySize: true)
}

public struct ScrollEdgeEffectStyle: Sendable { public static let automatic = Self(), hard = Self(), soft = Self() }

public struct ContentMarginPlacement: Sendable {
    public static let automatic = Self(), scrollContent = Self(), scrollIndicators = Self()
}

public enum ScrollTransitionPhase: Sendable {
    case topLeading, identity, bottomTrailing
    public var isIdentity: Bool { self == .identity }
    public var value: Double { self == .topLeading ? -1 : self == .bottomTrailing ? 1 : 0 }
}

/// What moves the content of a scroll view, if anything does.
public enum ScrollPhase: Hashable, Sendable {
    case idle, tracking, interacting, decelerating, animating
    public var isScrolling: Bool { self != .idle }
    init(_ phase: Components.ScrollView.Phase) {
        self =
            switch phase {
            case .idle: .idle
            case .tracking: .tracking
            case .interacting: .interacting
            case .decelerating: .decelerating
            case .animating: .animating
            }
    }
}

public struct ScrollPhaseChangeContext {
    public let geometry: ScrollGeometry
    /// In points per millisecond.
    public let velocity: CGVector?
}

/// Offsets count from where content begins, so an unscrolled view is at minus its insets.
public struct ScrollGeometry: Equatable, Sendable {
    public var contentOffset = CGPoint.zero, contentSize = CGSize.zero, contentInsets = EdgeInsets(),
        containerSize = CGSize.zero
    public init() {}
    public init(contentOffset: CGPoint, contentSize: CGSize, contentInsets: EdgeInsets, containerSize: CGSize) {
        self.contentOffset = contentOffset
        self.contentSize = contentSize
        self.contentInsets = contentInsets
        self.containerSize = containerSize
    }
    public var bounds: CGRect { CGRect(origin: contentOffset, size: containerSize) }
    public var visibleRect: CGRect {
        CGRect(
            origin: contentOffset,
            size: CGSize(width: containerSize.width + contentInsets.w, height: containerSize.height + contentInsets.h))
    }
}
