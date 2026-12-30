/// Something the app can do for Siri, Shortcuts or one of its own buttons. Only its own buttons are in the preview.
public protocol AppIntent: Sendable {
    associatedtype PerformResult: IntentResult
    typealias Parameter = IntentParameter
    static var title: LocalizedStringResource { get }
    static var description: IntentDescription? { get }
    static var openAppWhenRun: Bool { get }
    static var isDiscoverable: Bool { get }
    init()
    func perform() async throws -> PerformResult
}
extension AppIntent {
    public static var description: IntentDescription? { nil }
    public static var openAppWhenRun: Bool { false }
    public static var isDiscoverable: Bool { true }
}
public struct IntentDescription: ExpressibleByStringInterpolation, Sendable {
    public init(stringLiteral value: String) {}
    public init(_ text: LocalizedStringResource, categoryName: LocalizedStringResource? = nil) {}
}
public struct IntentDialog: ExpressibleByStringInterpolation, Sendable {
    public init(stringLiteral value: String) {}
    public init(_ text: LocalizedStringResource) {}
}

/// What a person or Shortcuts fills in.
@propertyWrapper public final class IntentParameter<Value>: @unchecked Sendable {
    private var value: Value?
    public init() {}
    public init(
        title: LocalizedStringResource, description: LocalizedStringResource? = nil, default value: Value? = nil
    ) {
        self.value = value
    }
    public var projectedValue: IntentParameter<Value> { self }
    public var wrappedValue: Value {
        get {
            if let value { return value }
            guard let none = Optional<Any>.none as? Value else { fatalError("A parameter of an intent was never set") }
            return none
        }
        set { value = newValue }
    }
}

public protocol IntentResult: Sendable {}
public protocol ProvidesDialog: IntentResult {}
public protocol ShowsSnippetView: IntentResult {}
public protocol OpensIntent: IntentResult {}
public protocol ReturnsValue<Value>: IntentResult { associatedtype Value }
public struct _IntentAnswer<Value>: ProvidesDialog, ShowsSnippetView, OpensIntent, ReturnsValue, @unchecked Sendable {}
extension IntentResult where Self == _IntentAnswer<Never> {
    public static func result() -> Self { Self() }
    public static func result(dialog: IntentDialog) -> Self { Self() }
    public static func result<V: View>(dialog: IntentDialog, view: V) -> Self { Self() }
    public static func result<V: View>(view: V) -> Self { Self() }
}
extension IntentResult {
    public static func result<V>(value: V) -> Self where Self == _IntentAnswer<V> { Self() }
    public static func result<V>(value: V, dialog: IntentDialog) -> Self where Self == _IntentAnswer<V> { Self() }
}

public struct AppShortcutPhrase<Intent: AppIntent>: ExpressibleByStringInterpolation, Sendable {
    public struct StringInterpolation: StringInterpolationProtocol {
        public enum Token: Sendable { case applicationName }
        public init(literalCapacity: Int, interpolationCount: Int) {}
        public mutating func appendLiteral(_ literal: String) {}
        public mutating func appendInterpolation(_ token: Token) {}
        public mutating func appendInterpolation<V>(_ parameter: KeyPath<Intent, IntentParameter<V>>) {}
    }
    public init(stringLiteral value: String) {}
    public init(stringInterpolation: StringInterpolation) {}
}
public struct AppShortcut: Sendable {
    public init<Intent: AppIntent>(
        intent: Intent, phrases: [AppShortcutPhrase<Intent>], shortTitle: LocalizedStringResource = "",
        systemImageName: String = ""
    ) {}
}
@resultBuilder public enum AppShortcutsBuilder {
    public static func buildBlock(_ shortcuts: AppShortcut...) -> [AppShortcut] { shortcuts }
}
public protocol AppShortcutsProvider {
    @AppShortcutsBuilder static var appShortcuts: [AppShortcut] { get }
}
extension AppShortcutsProvider { public static func updateAppShortcutParameters() {} }

public struct TypeDisplayRepresentation: ExpressibleByStringInterpolation, Sendable {
    public init(stringLiteral value: String) {}
    public init(name: LocalizedStringResource) {}
}
public struct DisplayRepresentation: ExpressibleByStringInterpolation, Sendable {
    public struct Image: Sendable {
        public init(systemName: String) {}
        public init(named: String) {}
    }
    public init(stringLiteral value: String) {}
    public init(title: LocalizedStringResource, subtitle: LocalizedStringResource? = nil, image: Image? = nil) {}
}
public protocol AppEnum: RawRepresentable, CaseIterable, Hashable, Sendable {
    static var typeDisplayRepresentation: TypeDisplayRepresentation { get }
    static var caseDisplayRepresentations: [Self: DisplayRepresentation] { get }
}
public protocol AppEntity: Identifiable, Sendable {
    associatedtype DefaultQuery: EntityQuery
    static var defaultQuery: DefaultQuery { get }
    static var typeDisplayRepresentation: TypeDisplayRepresentation { get }
    var displayRepresentation: DisplayRepresentation { get }
}
public protocol EntityQuery: Sendable {
    associatedtype Entity: AppEntity
    init()
    func entities(for identifiers: [Entity.ID]) async throws -> [Entity]
    func suggestedEntities() async throws -> [Entity]
}
extension EntityQuery { public func suggestedEntities() async throws -> [Entity] { [] } }
public protocol EntityStringQuery: EntityQuery { func entities(matching string: String) async throws -> [Entity] }
