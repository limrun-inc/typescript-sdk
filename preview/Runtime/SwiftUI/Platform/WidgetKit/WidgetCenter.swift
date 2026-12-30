/// Apps tell it that their widgets are out of date. A preview has no home screen with widgets on it.
public final class WidgetCenter: Sendable {
    public static let shared = WidgetCenter()
    public func reloadAllTimelines() {}
    public func reloadTimelines(ofKind kind: String) {}
}
