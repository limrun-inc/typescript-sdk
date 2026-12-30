/// One stored property of a model.
public struct _ModelField {
    let path: AnyKeyPath, isUnique: Bool, rule: Schema.Relationship.DeleteRule
    let target: (any PersistentModel.Type)?, isMany: Bool
    private let named: AnyKeyPath?
    private let read: (AnyObject) -> Any, write: (AnyObject, [any PersistentModel]) -> Void
    let copy: (AnyObject, AnyObject) -> Void

    public init<M: PersistentModel, V>(
        _ path: ReferenceWritableKeyPath<M, V>, isUnique: Bool = false,
        deleteRule: Schema.Relationship.DeleteRule = .nullify, inverse: AnyKeyPath? = nil
    ) {
        let relation = V.self as? any _ModelRelation.Type
        (self.path, self.isUnique, rule, named) = (path, isUnique, deleteRule, inverse)
        (target, isMany) = (relation?._target, relation?._isMany ?? false)
        read = { ($0 as! M)[keyPath: path] }
        write = { owner, models in
            func held<R: _ModelRelation>(_ old: R) -> V? { R._holding(models, instead: old) as? V }
            let owner = owner as! M
            guard let old = owner[keyPath: path] as? any _ModelRelation, let new = held(old) else { return }
            owner[keyPath: path] = new
        }
        copy = { ($1 as! M)[keyPath: path] = ($0 as! M)[keyPath: path] }
    }

    nonisolated(unsafe) private static var known: [ObjectIdentifier: [_ModelField]] = [:]
    static func all(_ type: any PersistentModel.Type) -> [_ModelField] {
        if let fields = known[ObjectIdentifier(type)] { return fields }
        let fields = type._fields
        known[ObjectIdentifier(type)] = fields
        return fields
    }

    func models(_ owner: any PersistentModel) -> [any PersistentModel] {
        target == nil ? [] : (read(owner) as? any _ModelRelation)?._models ?? []
    }
    func add(_ model: any PersistentModel, to owner: any PersistentModel) {
        let held = models(owner)
        if !held.contains(where: { $0 === model }) { write(owner, held + [model]) }
    }
    func remove(_ model: any PersistentModel, from owner: any PersistentModel) {
        let held = models(owner)
        let rest = held.filter { $0 !== model }
        if rest.count < held.count { write(owner, rest) }
    }
    func isSame(_ a: any PersistentModel, _ b: any PersistentModel) -> Bool {
        guard let x = read(a) as? AnyHashable, let y = read(b) as? AnyHashable else { return false }
        return x == y
    }

    /// The property on the other side: the one either of them names, or else the only one that fits. Two lists that
    /// name nothing stay apart.
    func inverse(in owner: any PersistentModel.Type) -> _ModelField? {
        guard let target else { return nil }
        let others = Self.all(target).filter { $0.target.map { $0 == owner } ?? false }
        if let named { return others.first { $0.path == named } }
        if let other = others.first(where: { $0.named == path }) { return other }
        guard let other = others.first, others.count == 1, other.named == nil, other.path != path,
            !(isMany && other.isMany)
        else { return nil }
        return other
    }

    /// Makes the models that a new one points at point back.
    static func link(_ model: any PersistentModel) {
        for field in all(type(of: model)) {
            guard let inverse = field.inverse(in: type(of: model)) else { continue }
            for other in field.models(model) { inverse.add(model, to: other) }
        }
    }
}
