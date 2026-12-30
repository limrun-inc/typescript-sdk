/// Where the rows of a table or a collection come from after a change: the place each had before, or nil if it is new.
struct ListOrder {
    var sections: [(old: Int?, rows: [IndexPath?])]

    /// What is there now, of `counts` rows per section.
    init(_ counts: [Int]) {
        sections = counts.enumerated().map { s, count in (s, (0..<count).map { IndexPath(row: $0, section: s) }) }
    }

    /// What an app wants to change. As in UIKit, what goes is named by its old place, and what comes by its new one.
    struct Changes {
        var goneRows: [IndexPath] = [], newRows: [IndexPath] = [], movedRows: [(from: IndexPath, to: IndexPath)] = []
        var goneSections = IndexSet(), newSections = IndexSet()
        /// By their old places.
        var staleRows: Set<IndexPath> = [], staleSections = IndexSet()
        var isEmpty: Bool {
            goneRows.isEmpty && newRows.isEmpty && movedRows.isEmpty && staleRows.isEmpty && goneSections.isEmpty
                && newSections.isEmpty && staleSections.isEmpty
        }
    }
    mutating func apply(_ c: Changes) {
        for path in (c.goneRows + c.movedRows.map(\.from)).sorted(by: >)
        where path.section < sections.count && path.row < sections[path.section].rows.count {
            sections[path.section].rows.remove(at: path.row)
        }
        for s in c.goneSections.reversed() where s < sections.count { sections.remove(at: s) }
        for s in c.newSections { sections.insert((nil, []), at: min(s, sections.count)) }
        let coming = c.newRows.map { ($0, IndexPath?.none) } + c.movedRows.map { ($0.to, $0.from) }
        for (path, old) in coming.sorted(by: { $0.0 < $1.0 }) where path.section < sections.count {
            sections[path.section].rows.insert(old, at: min(path.row, sections[path.section].rows.count))
        }
    }
}

/// Something that shows rows and can bring them into another order.
@MainActor protocol ListReordering: AnyObject {
    func rearrange(_ order: ListOrder, stale: Set<IndexPath>, isAnimated: Bool)
    func reloadData()
}

/// The sections and items of a list at one time.
public struct NSDiffableDataSourceSnapshot<SectionIdentifierType: Hashable, ItemIdentifierType: Hashable> {
    public typealias SectionID = SectionIdentifierType
    public typealias ItemID = ItemIdentifierType
    private var all: [(section: SectionID, items: [ItemID])] = []
    public private(set) var reloadedItemIdentifiers: [ItemID] = [], reconfiguredItemIdentifiers: [ItemID] = [],
        reloadedSectionIdentifiers: [SectionID] = []
    public init() {}

    public var numberOfItems: Int { all.reduce(0) { $0 + $1.items.count } }
    public var numberOfSections: Int { all.count }
    public var sectionIdentifiers: [SectionID] { all.map(\.section) }
    public var itemIdentifiers: [ItemID] { all.flatMap(\.items) }
    public func numberOfItems(inSection id: SectionID) -> Int { itemIdentifiers(inSection: id).count }
    public func itemIdentifiers(inSection id: SectionID) -> [ItemID] { all.first { $0.section == id }?.items ?? [] }
    public func sectionIdentifier(containingItem id: ItemID) -> SectionID? {
        all.first { $0.items.contains(id) }?.section
    }
    public func indexOfItem(_ id: ItemID) -> Int? { itemIdentifiers.firstIndex(of: id) }
    public func indexOfSection(_ id: SectionID) -> Int? { all.firstIndex { $0.section == id } }

    public mutating func appendSections(_ ids: [SectionID]) { all += ids.map { ($0, []) } }
    public mutating func insertSections(_ ids: [SectionID], beforeSection id: SectionID) { insert(ids, at: id, 0) }
    public mutating func insertSections(_ ids: [SectionID], afterSection id: SectionID) { insert(ids, at: id, 1) }
    private mutating func insert(_ ids: [SectionID], at id: SectionID, _ plus: Int) {
        guard let at = indexOfSection(id) else { return }
        all.insert(contentsOf: ids.map { ($0, []) }, at: at + plus)
    }
    public mutating func deleteSections(_ ids: [SectionID]) { all.removeAll { ids.contains($0.section) } }
    public mutating func moveSection(_ id: SectionID, beforeSection other: SectionID) { move(id, other, 0) }
    public mutating func moveSection(_ id: SectionID, afterSection other: SectionID) { move(id, other, 1) }
    private mutating func move(_ id: SectionID, _ other: SectionID, _ plus: Int) {
        guard id != other, let at = indexOfSection(id) else { return }
        let one = all.remove(at: at)
        all.insert(one, at: indexOfSection(other)! + plus)
    }
    public mutating func reloadSections(_ ids: [SectionID]) { reloadedSectionIdentifiers += ids }

    public mutating func appendItems(_ ids: [ItemID], toSection id: SectionID? = nil) {
        guard let at = id.map({ indexOfSection($0) }) ?? all.indices.last else { return }
        all[at].items += ids
    }
    public mutating func insertItems(_ ids: [ItemID], beforeItem id: ItemID) { insert(ids, at: id, 0) }
    public mutating func insertItems(_ ids: [ItemID], afterItem id: ItemID) { insert(ids, at: id, 1) }
    private mutating func insert(_ ids: [ItemID], at id: ItemID, _ plus: Int) {
        guard let (s, i) = place(of: id) else { return }
        all[s].items.insert(contentsOf: ids, at: i + plus)
    }
    public mutating func deleteItems(_ ids: [ItemID]) {
        let gone = Set(ids)
        for s in all.indices { all[s].items.removeAll { gone.contains($0) } }
    }
    public mutating func deleteAllItems() { all = [] }
    public mutating func moveItem(_ id: ItemID, beforeItem other: ItemID) { move(id, other, 0) }
    public mutating func moveItem(_ id: ItemID, afterItem other: ItemID) { move(id, other, 1) }
    private mutating func move(_ id: ItemID, _ other: ItemID, _ plus: Int) {
        guard id != other, place(of: other) != nil else { return }
        deleteItems([id])
        insert([id], at: other, plus)
    }
    public mutating func reloadItems(_ ids: [ItemID]) { reloadedItemIdentifiers += ids }
    public mutating func reconfigureItems(_ ids: [ItemID]) { reconfiguredItemIdentifiers += ids }

    func place(of id: ItemID) -> (section: Int, item: Int)? {
        for (s, one) in all.enumerated() { if let i = one.items.firstIndex(of: id) { return (s, i) } }
        return nil
    }
    func item(at path: IndexPath) -> ItemID? {
        guard all.indices.contains(path.section), all[path.section].items.indices.contains(path.item) else {
            return nil
        }
        return all[path.section].items[path.item]
    }
    /// How to get here from another snapshot, and which of the old places have to be filled anew.
    func order(from old: Self) -> (ListOrder, stale: Set<IndexPath>) {
        var places: [ItemID: IndexPath] = [:]
        for (s, one) in old.all.enumerated() {
            for (i, id) in one.items.enumerated() { places[id] = IndexPath(item: i, section: s) }
        }
        var order = ListOrder([])
        order.sections = all.map { one in (old.indexOfSection(one.section), one.items.map { places[$0] }) }
        let stale =
            reloadedItemIdentifiers + reconfiguredItemIdentifiers
            + reloadedSectionIdentifiers.flatMap(itemIdentifiers(inSection:))
        return (order, Set(stale.compactMap { places[$0] }))
    }
    /// What it wanted to have filled anew counts only once.
    var settled: Self {
        var new = self
        (new.reloadedItemIdentifiers, new.reconfiguredItemIdentifiers, new.reloadedSectionIdentifiers) = ([], [], [])
        return new
    }
}
extension NSDiffableDataSourceSnapshot: @unchecked Sendable {}

/// What the data sources of tables and collections with snapshots have in common.
@MainActor @preconcurrency open class _DiffableDataSource<SectionID: Hashable, ItemID: Hashable>: NSObject {
    weak var list: (any ListReordering)?
    var now = NSDiffableDataSourceSnapshot<SectionID, ItemID>()
    init(_ list: any ListReordering) {
        self.list = list
        super.init()
    }
    open func apply(
        _ new: NSDiffableDataSourceSnapshot<SectionID, ItemID>, animatingDifferences: Bool = true,
        completion: (() -> Void)? = nil
    ) {
        let (order, stale) = new.order(from: now)
        now = new.settled
        list?.rearrange(order, stale: stale, isAnimated: animatingDifferences)
        completion?()
    }
    open func apply(_ new: NSDiffableDataSourceSnapshot<SectionID, ItemID>, animatingDifferences: Bool = true) async {
        apply(new, animatingDifferences: animatingDifferences, completion: nil)
    }
    open func applySnapshotUsingReloadData(
        _ new: NSDiffableDataSourceSnapshot<SectionID, ItemID>, completion: (() -> Void)? = nil
    ) {
        now = new.settled
        list?.reloadData()
        completion?()
    }
    open func snapshot() -> NSDiffableDataSourceSnapshot<SectionID, ItemID> { now }
    open func itemIdentifier(for path: IndexPath) -> ItemID? { now.item(at: path) }
    open func indexPath(for id: ItemID) -> IndexPath? {
        now.place(of: id).map { IndexPath(item: $0.item, section: $0.section) }
    }
    open func sectionIdentifier(for index: Int) -> SectionID? {
        now.sectionIdentifiers.indices.contains(index) ? now.sectionIdentifiers[index] : nil
    }
    open func index(for id: SectionID) -> Int? { now.indexOfSection(id) }
}
