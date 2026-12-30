/// The page has no way to make a screen reader speak yet, so posting these does nothing.
public enum AccessibilityNotification {
    public struct Announcement: Sendable {
        public init(_ message: AttributedString) {}
        public init(_ message: String) {}
        public func post() {}
    }
    public struct ScreenChanged: Sendable {
        public init(_ message: String? = nil) {}
        public func post() {}
    }
    public struct LayoutChanged: Sendable {
        public init(_ message: String? = nil) {}
        public func post() {}
    }
}
