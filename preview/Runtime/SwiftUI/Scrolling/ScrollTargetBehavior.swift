/// Where a scroll view is about to stop. An app can choose another place.
public struct ScrollTarget {
    public var rect: CGRect, anchor: UnitPoint?
    public init(rect: CGRect, anchor: UnitPoint? = nil) { (self.rect, self.anchor) = (rect, anchor) }
}

@dynamicMemberLookup public struct ScrollTargetBehaviorContext {
    public let originalTarget: ScrollTarget
    /// In points per millisecond.
    public let velocity: CGVector
    public let contentSize: CGSize, containerSize: CGSize, axes: Axis.Set
    /// Where the content was when the finger lifted.
    let released: CGPoint
    let targets: [CGRect], environment: EnvironmentValues
    public subscript<T>(dynamicMember path: KeyPath<EnvironmentValues, T>) -> T { environment[keyPath: path] }
}

@MainActor @preconcurrency public protocol ScrollTargetBehavior {
    typealias TargetContext = ScrollTargetBehaviorContext
    func updateTarget(_ target: inout ScrollTarget, context: TargetContext)
}

public struct PagingScrollTargetBehavior: ScrollTargetBehavior {
    public nonisolated init() {}
    public func updateTarget(_ target: inout ScrollTarget, context: TargetContext) {
        let page = context.containerSize
        if context.axes.contains(.horizontal), page.width > 0 {
            target.rect.origin.x = (target.rect.minX / page.width).rounded() * page.width
        }
        if context.axes.contains(.vertical), page.height > 0 {
            target.rect.origin.y = (target.rect.minY / page.height).rounded() * page.height
        }
    }
}

/// Stops where the closest view begins.
public struct ViewAlignedScrollTargetBehavior: ScrollTargetBehavior {
    public struct LimitBehavior: Sendable {
        /// Whether it stops one view after the closest one when the finger lifts, however fast it goes.
        let isLimited: Bool
        public static let automatic = Self(isLimited: true), always = automatic, alwaysByFew = automatic,
            alwaysByOne = automatic, never = Self(isLimited: false)
    }
    let limit: LimitBehavior
    public nonisolated init(limitBehavior: LimitBehavior = .automatic) { limit = limitBehavior }

    public func updateTarget(_ target: inout ScrollTarget, context: TargetContext) {
        if context.axes.contains(.horizontal) {
            target.rect.origin.x = start(
                target.rect.minX, from: context.released.x, context.targets.map(\.minX))
        }
        if context.axes.contains(.vertical) {
            target.rect.origin.y = start(
                target.rect.minY, from: context.released.y, context.targets.map(\.minY))
        }
    }
    private func start(_ place: CGFloat, from released: CGFloat, _ starts: [CGFloat]) -> CGFloat {
        let starts = Set(starts).sorted()
        func closest(_ place: CGFloat) -> Int? {
            starts.indices.min { abs(starts[$0] - place) < abs(starts[$1] - place) }
        }
        guard var new = closest(place) else { return place }
        if limit.isLimited, let old = closest(released) { new = min(max(new, old - 1), old + 1) }
        return starts[min(max(0, new), starts.count - 1)]
    }
}

extension ScrollTargetBehavior where Self == PagingScrollTargetBehavior {
    public nonisolated static var paging: Self { Self() }
}
extension ScrollTargetBehavior where Self == ViewAlignedScrollTargetBehavior {
    public nonisolated static var viewAligned: Self { Self() }
    public nonisolated static func viewAligned(limitBehavior: ViewAlignedScrollTargetBehavior.LimitBehavior) -> Self {
        Self(limitBehavior: limitBehavior)
    }
}

private struct ScrollBehaviorKey: EnvironmentKey {
    nonisolated(unsafe) static let defaultValue: (any ScrollTargetBehavior)? = nil
}
extension EnvironmentValues {
    var scrollBehavior: (any ScrollTargetBehavior)? {
        get { self[ScrollBehaviorKey.self] }
        set { self[ScrollBehaviorKey.self] = newValue }
    }
}

extension View {
    public func scrollTargetBehavior(_ behavior: some ScrollTargetBehavior) -> some View {
        env { $0.scrollBehavior = behavior }
    }
}
