public protocol NSFetchedResultsSectionInfo {
    var name: String { get }
    var indexTitle: String? { get }
    var numberOfObjects: Int { get }
    var objects: [Any]? { get }
}
private struct SectionInfo: NSFetchedResultsSectionInfo {
    let name: String
    var all: [NSManagedObject]
    var indexTitle: String? { name.first.map { $0.uppercased() } }
    var numberOfObjects: Int { all.count }
    var objects: [Any]? { all }
}

public enum NSFetchedResultsChangeType: UInt, Sendable { case insert = 1, delete, move, update }

@MainActor @preconcurrency public protocol NSFetchedResultsControllerDelegate: AnyObject {
    func controllerWillChangeContent(_ controller: NSFetchedResultsController<any NSFetchRequestResult>)
    func controllerDidChangeContent(_ controller: NSFetchedResultsController<any NSFetchRequestResult>)
    func controller(
        _ controller: NSFetchedResultsController<any NSFetchRequestResult>, didChange object: Any,
        at indexPath: IndexPath?, for type: NSFetchedResultsChangeType, newIndexPath: IndexPath?)
    func controller(
        _ controller: NSFetchedResultsController<any NSFetchRequestResult>,
        didChange section: any NSFetchedResultsSectionInfo, atSectionIndex index: Int,
        for type: NSFetchedResultsChangeType)
}
extension NSFetchedResultsControllerDelegate {
    public func controllerWillChangeContent(_ controller: NSFetchedResultsController<any NSFetchRequestResult>) {}
    public func controllerDidChangeContent(_ controller: NSFetchedResultsController<any NSFetchRequestResult>) {}
    public func controller(
        _ controller: NSFetchedResultsController<any NSFetchRequestResult>, didChange object: Any,
        at indexPath: IndexPath?, for type: NSFetchedResultsChangeType, newIndexPath: IndexPath?
    ) {}
    public func controller(
        _ controller: NSFetchedResultsController<any NSFetchRequestResult>,
        didChange section: any NSFetchedResultsSectionInfo, atSectionIndex index: Int,
        for type: NSFetchedResultsChangeType
    ) {}
}

/// The results of a request in sections, which tells its delegate what changed whenever its context does.
@MainActor @preconcurrency
open class NSFetchedResultsController<ResultType>: NSObject {
    public let fetchRequest: NSFetchRequest<ResultType>, managedObjectContext: NSManagedObjectContext
    public let sectionNameKeyPath: String?, cacheName: String?
    public weak var delegate: (any NSFetchedResultsControllerDelegate)?
    public private(set) var fetchedObjects: [ResultType]?
    private var parts: [SectionInfo] = []
    private var observer: Any?
    /// The delegate's methods take a controller of any kind of result, which in Swift is another class than this one.
    /// They get one that shows the same and is equal to this.
    private var forDelegate: NSFetchedResultsController<any NSFetchRequestResult>?
    private weak var original: NSObject?

    public init(
        fetchRequest: NSFetchRequest<ResultType>, managedObjectContext context: NSManagedObjectContext,
        sectionNameKeyPath: String?, cacheName name: String?
    ) {
        (self.fetchRequest, managedObjectContext) = (fetchRequest, context)
        (self.sectionNameKeyPath, cacheName) = (sectionNameKeyPath, name)
    }
    open class func deleteCache(withName name: String?) {}

    open func performFetch() throws {
        show(try managedObjectContext.fetch(fetchRequest))
        guard observer == nil else { return }
        observer = NotificationCenter.default.addObserver(
            forName: .NSManagedObjectContextObjectsDidChange, object: managedObjectContext, queue: nil
        ) { [weak self] note in
            MainActor.assumeIsolated { self?.changed(note.userInfo ?? [:]) }
        }
    }
    private func show(_ all: [ResultType]) {
        fetchedObjects = all
        parts = []
        for case let object as NSManagedObject in all {
            let name = sectionNameKeyPath.map { path in
                NamedValue.at(path, of: object).map { "\($0)" } ?? ""
            }
            if let name, parts.last?.name != name { parts.append(SectionInfo(name: name, all: [])) }
            if parts.isEmpty { parts.append(SectionInfo(name: "", all: [])) }
            parts[parts.count - 1].all.append(object)
        }
        if parts.isEmpty, sectionNameKeyPath == nil { parts = [SectionInfo(name: "", all: [])] }
    }

    open var sections: [any NSFetchedResultsSectionInfo]? { fetchedObjects == nil ? nil : parts }
    open var sectionIndexTitles: [String] { parts.compactMap(\.indexTitle) }
    open func sectionIndexTitle(forSectionName name: String) -> String? { name.first.map { $0.uppercased() } }
    open func section(forSectionIndexTitle title: String, at index: Int) -> Int { index }
    open func object(at path: IndexPath) -> ResultType { parts[path[0]].all[path[1]] as! ResultType }
    open func indexPath(forObject object: ResultType) -> IndexPath? {
        (object as? NSManagedObject).flatMap { places()[ObjectIdentifier($0)] }
    }
    private func places() -> [ObjectIdentifier: IndexPath] {
        var places: [ObjectIdentifier: IndexPath] = [:]
        for (section, part) in parts.enumerated() {
            for (row, object) in part.all.enumerated() { places[ObjectIdentifier(object)] = [section, row] }
        }
        return places
    }

    private func mirrored() -> NSFetchedResultsController<any NSFetchRequestResult> {
        if let me = self as? NSFetchedResultsController<any NSFetchRequestResult> { return me }
        let mirror =
            forDelegate
            ?? NSFetchedResultsController<any NSFetchRequestResult>(
                fetchRequest: NSFetchRequest(entityName: fetchRequest.entityName ?? ""),
                managedObjectContext: managedObjectContext, sectionNameKeyPath: sectionNameKeyPath,
                cacheName: cacheName)
        (forDelegate, mirror.original, mirror.parts) = (mirror, self, parts)
        mirror.fetchedObjects = fetchedObjects?.compactMap { $0 as? any NSFetchRequestResult }
        return mirror
    }
    open override func isEqual(_ object: Any?) -> Bool {
        guard let other = object as? NSObject else { return false }
        return self === other || other === original || other === forDelegate
    }

    private func changed(_ info: [AnyHashable: Any]) {
        guard let all = try? managedObjectContext.fetch(fetchRequest) else { return }
        let before = places()
        let old = parts
        show(all)
        let after = places()
        let new = parts
        let touched = [NSUpdatedObjectsKey, NSRefreshedObjectsKey].flatMap { key in
            (info[key] as? Set<NSManagedObject>).map(Array.init) ?? []
        }
        let updated = Set(touched.map(ObjectIdentifier.init))
        // Objects next to a new one also have another place, but only those that passed another one moved.
        let kept = old.flatMap(\.all).filter { after[ObjectIdentifier($0)] != nil }.map(ObjectIdentifier.init)
        let order = new.flatMap(\.all).filter { before[ObjectIdentifier($0)] != nil }.map(ObjectIdentifier.init)
        var moved = Set(
            order.difference(from: kept).compactMap { change -> ObjectIdentifier? in
                if case .insert(_, let object, _) = change { object } else { nil }
            })
        for object in order where old[before[object]![0]].name != new[after[object]![0]].name { moved.insert(object) }
        let gone = old.flatMap(\.all).filter { after[ObjectIdentifier($0)] == nil }
        let come = new.flatMap(\.all).filter { before[ObjectIdentifier($0)] == nil }
        let known = new.flatMap(\.all).filter {
            before[ObjectIdentifier($0)] != nil
                && (moved.contains(ObjectIdentifier($0)) || updated.contains(ObjectIdentifier($0)))
        }
        if gone.isEmpty, come.isEmpty, known.isEmpty { return }
        guard let delegate else { return }
        let me = mirrored()
        delegate.controllerWillChangeContent(me)
        for (index, part) in old.enumerated() where !new.contains(where: { $0.name == part.name }) {
            delegate.controller(me, didChange: part, atSectionIndex: index, for: .delete)
        }
        for (index, part) in new.enumerated() where !old.contains(where: { $0.name == part.name }) {
            delegate.controller(me, didChange: part, atSectionIndex: index, for: .insert)
        }
        for object in gone {
            delegate.controller(
                me, didChange: object, at: before[ObjectIdentifier(object)], for: .delete, newIndexPath: nil)
        }
        for object in come {
            delegate.controller(
                me, didChange: object, at: nil, for: .insert, newIndexPath: after[ObjectIdentifier(object)])
        }
        for object in known {
            let id = ObjectIdentifier(object)
            delegate.controller(
                me, didChange: object, at: before[id], for: moved.contains(id) ? .move : .update,
                newIndexPath: after[id])
        }
        delegate.controllerDidChangeContent(me)
    }
}
