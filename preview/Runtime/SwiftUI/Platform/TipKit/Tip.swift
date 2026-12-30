/// A hint about something the app can do.
@MainActor @preconcurrency public protocol Tip: Identifiable, Sendable {
    typealias Action = Tips.Action
    typealias Option = Tips.Option
    typealias Rule = Tips.Rule
    var title: Text { get }
    var message: Text? { get }
    var image: Image? { get }
    @Tips.ListBuilder<Tips.Action> var actions: [Tips.Action] { get }
    @Tips.ListBuilder<Tips.Option> var options: [Tips.Option] { get }
    @Tips.ListBuilder<Tips.Rule> var rules: [Tips.Rule] { get }
}
extension Tip {
    public nonisolated var id: String { "\(Self.self)" }
    public var message: Text? { nil }
    public var image: Image? { nil }
    public var actions: [Tips.Action] { [] }
    public var options: [Tips.Option] { [] }
    public var rules: [Tips.Rule] { [] }
    public func invalidate(reason: Tips.InvalidationReason) { Tips.gone.ids.insert(AnyHashable(id)) }
    public var shouldDisplay: Bool { !Tips.gone.ids.contains(AnyHashable(id)) }
}

@MainActor public enum Tips {
    public struct Action: Identifiable, @unchecked Sendable {
        public let id: String
        let label: Text, handler: () -> Void
        public init(id: String = UUID().uuidString, title: String, perform handler: @escaping () -> Void = {}) {
            (self.id, label, self.handler) = (id, Text(verbatim: title), handler)
        }
        public init(
            id: String = UUID().uuidString, perform handler: @escaping () -> Void = {}, _ label: () -> Text
        ) { (self.id, self.label, self.handler) = (id, label(), handler) }
    }
    public struct Option: Sendable {}
    public struct Rule: Sendable {}
    public enum InvalidationReason: Sendable { case actionPerformed, displayCountExceeded, tipClosed }
    @resultBuilder public enum ListBuilder<Element> {
        public static func buildExpression(_ element: Element) -> [Element] { [element] }
        public static func buildBlock(_ parts: [Element]...) -> [Element] { parts.flatMap { $0 } }
        public static func buildOptional(_ part: [Element]?) -> [Element] { part ?? [] }
        public static func buildEither(first: [Element]) -> [Element] { first }
        public static func buildEither(second: [Element]) -> [Element] { second }
    }
    public struct ConfigurationOption: Sendable {
        public enum DisplayFrequency: Sendable { case immediate, hourly, daily, weekly, monthly }
        public enum DatastoreLocation: Sendable { case applicationDefault }
        public static func displayFrequency(_ frequency: DisplayFrequency) -> Self { Self() }
        public static func datastoreLocation(_ location: DatastoreLocation) -> Self { Self() }
    }
    @Observable final class Gone { var ids: Set<AnyHashable> = [] }
    /// Tips that were closed. They come back when the app starts again.
    static let gone = Gone()
    public static func configure(_ options: [ConfigurationOption] = []) throws {}
    public static func resetDatastore() throws { gone.ids = [] }
    public static func showAllTipsForTesting() { gone.ids = [] }
}
