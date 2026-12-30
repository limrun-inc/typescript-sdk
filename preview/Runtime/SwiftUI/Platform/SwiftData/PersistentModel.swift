/// A class marked `@Model`. The compiler makes it `@Observable`, lists its properties and reports every change to them.
public protocol PersistentModel: AnyObject, Observable, Hashable, Identifiable, _ModelRelation {
    static var _fields: [_ModelField] { get }
    var _state: _ModelState { get }
}

/// Which model an object is and where it is kept.
public final class _ModelState: @unchecked Sendable {
    let id: UUID
    weak var context: ModelContext?
    var isDeleted = false
    public init() { id = UUID() }
}

public struct PersistentIdentifier: Hashable, Codable, Sendable, Identifiable {
    public let entityName: String
    let value: UUID
    public var id: UUID { value }
    public var storeIdentifier: String? { "preview" }
}

extension PersistentModel {
    public var persistentModelID: PersistentIdentifier { .init(entityName: "\(Self.self)", value: _state.id) }
    public var id: PersistentIdentifier { persistentModelID }
    public var modelContext: ModelContext? { _state.context }
    public var isDeleted: Bool { _state.isDeleted }
    public var hasChanges: Bool { _state.context?.hasChanges ?? false }
    public static func == (a: Self, b: Self) -> Bool { a === b }
    public func hash(into hasher: inout Hasher) { hasher.combine(ObjectIdentifier(self)) }

    /// Runs after a property got a new value.
    public func _changed<V>(_ path: ReferenceWritableKeyPath<Self, V>, _ old: V) {
        let context = _state.context
        if context?.isUndoing == true { return }
        context?.changed { self[keyPath: path] = old }
        guard let field = ModelField.all(Self.self).first(where: { $0.path == path }), field.target != nil else {
            return
        }
        let now = field.models(self)
        let before = (old as? any _ModelRelation)?._models ?? []
        if let inverse = field.inverse(in: Self.self) {
            for m in before where !now.contains(where: { $0 === m }) { inverse.remove(self, from: m) }
            for m in now where !before.contains(where: { $0 === m }) { inverse.add(self, to: m) }
        }
        if let context { for m in now where m._state.context == nil { context.insert(any: m) } }
    }
    /// Runs at the end of an initializer, whose values are set without a report.
    public func _made() { ModelField.link(self) }
}
typealias ModelField = _ModelField

/// What a property can hold for it to point at other models: one, perhaps one, or a list.
public protocol _ModelRelation {
    static var _target: any PersistentModel.Type { get }
    static var _isMany: Bool { get }
    static func _holding(_ models: [any PersistentModel], instead old: Self) -> Self
    var _models: [any PersistentModel] { get }
}
extension PersistentModel {
    public static var _target: any PersistentModel.Type { self }
    public static var _isMany: Bool { false }
    public static func _holding(_ models: [any PersistentModel], instead old: Self) -> Self {
        models.last as? Self ?? old
    }
    public var _models: [any PersistentModel] { [self] }
}
extension Array: _ModelRelation where Element: PersistentModel {
    public static var _target: any PersistentModel.Type { Element.self }
    public static var _isMany: Bool { true }
    public static func _holding(_ models: [any PersistentModel], instead old: Self) -> Self {
        models.compactMap { $0 as? Element }
    }
    public var _models: [any PersistentModel] { self }
}
extension Optional: _ModelRelation where Wrapped: _ModelRelation {
    public static var _target: any PersistentModel.Type { Wrapped._target }
    public static var _isMany: Bool { Wrapped._isMany }
    public static func _holding(_ models: [any PersistentModel], instead old: Self) -> Self {
        if let old { return Wrapped._holding(models, instead: old) }
        return models.last as? Wrapped ?? models as? Wrapped
    }
    public var _models: [any PersistentModel] { self?._models ?? [] }
}
