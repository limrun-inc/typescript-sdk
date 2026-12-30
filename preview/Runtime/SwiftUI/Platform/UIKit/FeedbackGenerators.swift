@MainActor @preconcurrency public final class UIImpactFeedbackGenerator {
    public enum FeedbackStyle: Sendable { case light, medium, heavy, soft, rigid }
    public init(style: FeedbackStyle = .medium) {}
    public init(style: FeedbackStyle, view: UIView) {}
    public func impactOccurred(intensity: CGFloat = 1) {}
    public func prepare() {}
}

@MainActor @preconcurrency public final class UINotificationFeedbackGenerator {
    public enum FeedbackType: Sendable { case success, warning, error }
    public init() {}
    public func notificationOccurred(_ t: FeedbackType) {}
    public func prepare() {}
}

@MainActor @preconcurrency public final class UISelectionFeedbackGenerator {
    public init() {}
    public func selectionChanged() {}
    public func prepare() {}
}
