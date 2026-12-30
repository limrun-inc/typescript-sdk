public protocol ActivityAttributes: Codable {
    associatedtype ContentState: Codable, Hashable
}
public struct ActivityContent<State: Codable & Hashable>: @unchecked Sendable {
    public var state: State, staleDate: Date?, relevanceScore: Double
    public init(state: State, staleDate: Date?, relevanceScore: Double = 0) {
        (self.state, self.staleDate, self.relevanceScore) = (state, staleDate, relevanceScore)
    }
}
public enum ActivityState: Sendable { case active, ended, dismissed, stale, pending }
public enum ActivityAuthorizationError: Error { case unsupported, denied, visibility }
public struct ActivityUIDismissalPolicy: Sendable {
    public static let `default` = Self(), immediate = Self()
    public static func after(_ date: Date) -> Self { Self() }
}
public struct PushType: Sendable { public static let token = Self() }
public final class ActivityAuthorizationInfo: Sendable {
    public init() {}
    public var areActivitiesEnabled: Bool { false }
}
/// Behaves as if the person had switched live activities off, because the preview has no lock screen to show them on.
public final class Activity<Attributes: ActivityAttributes>: Identifiable, @unchecked Sendable {
    public typealias ContentState = Attributes.ContentState
    public let id = UUID().uuidString, attributes: Attributes
    public private(set) var content: ActivityContent<ContentState>
    public var activityState: ActivityState { .ended }
    public static var activities: [Activity] { [] }
    private init(_ attributes: Attributes, _ content: ActivityContent<ContentState>) {
        (self.attributes, self.content) = (attributes, content)
    }
    @discardableResult public static func request(
        attributes: Attributes, content: ActivityContent<ContentState>, pushType: PushType? = nil
    ) throws -> Activity { throw ActivityAuthorizationError.denied }
    public func update(_ content: ActivityContent<ContentState>) async { self.content = content }
    public func end(
        _ content: ActivityContent<ContentState>?, dismissalPolicy: ActivityUIDismissalPolicy = .default
    ) async {}
}
