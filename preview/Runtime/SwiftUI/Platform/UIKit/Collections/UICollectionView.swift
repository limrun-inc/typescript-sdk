/// Cells where a layout puts them. Only those on the screen, and a few around them, exist. Specified in
/// Specs/Platform/UIKitCollections.md.
@MainActor @preconcurrency open class UICollectionView: UIScrollView, ListReordering {
    public enum ScrollDirection: Int, Sendable { case vertical, horizontal }
    public enum ElementCategory: UInt, Sendable { case cell, supplementaryView, decorationView }
    public struct ScrollPosition: OptionSet, Sendable {
        public let rawValue: UInt
        public init(rawValue: UInt) { self.rawValue = rawValue }
        public static let top = Self(rawValue: 1), centeredVertically = Self(rawValue: 2), bottom = Self(rawValue: 4)
        public static let left = Self(rawValue: 8), centeredHorizontally = Self(rawValue: 16),
            right = Self(rawValue: 32)
    }
    public nonisolated static let elementKindSectionHeader = "UICollectionElementKindSectionHeader"
    public nonisolated static let elementKindSectionFooter = "UICollectionElementKindSectionFooter"

    public weak var delegate: (any UICollectionViewDelegate)? {
        get { hears as? any UICollectionViewDelegate }
        set {
            hears = newValue
            layoutChanged()
        }
    }
    public weak var dataSource: (any UICollectionViewDataSource)? { didSet { reloadData() } }
    open weak var prefetchDataSource: (any UICollectionViewDataSourcePrefetching)?
    open var isPrefetchingEnabled = true, dragInteractionEnabled = true, selectionFollowsFocus = false,
        remembersLastFocusedIndexPath = false
    open var collectionViewLayout: UICollectionViewLayout {
        didSet {
            guard collectionViewLayout !== oldValue else { return }
            oldValue.collectionView = nil
            take(collectionViewLayout)
        }
    }

    public init(frame: CGRect, collectionViewLayout layout: UICollectionViewLayout) {
        collectionViewLayout = layout
        super.init(frame: frame)
        take(layout)
    }
    public required init?(coder: NSCoder) { nil }
    private func take(_ layout: UICollectionViewLayout) {
        layout.collectionView = self
        layoutChanged()
    }
    open func setCollectionViewLayout(
        _ layout: UICollectionViewLayout, animated: Bool, completion: ((Bool) -> Void)? = nil
    ) {
        func change() {
            collectionViewLayout = layout
            layoutIfNeeded()
        }
        if animated, window != nil { UIView.animate(withDuration: 0.3, animations: change) } else { change() }
        completion?(true)
    }
    open var backgroundView: UIView? {
        didSet {
            oldValue?.removeFromSuperview()
            if let backgroundView { insertSubview(backgroundView, at: 0) }
            setNeedsLayout()
        }
    }

    // MARK: Data

    private var counts: [Int]?
    private func load() -> [Int] {
        if let counts { return counts }
        guard let dataSource else { return [] }
        // Asking may lead back here.
        counts = []
        let new = (0..<max(0, dataSource.numberOfSections(in: self))).map {
            max(0, dataSource.collectionView(self, numberOfItemsInSection: $0))
        }
        counts = new
        return new
    }
    open var numberOfSections: Int { load().count }
    open func numberOfItems(inSection s: Int) -> Int { load().indices.contains(s) ? load()[s] : 0 }
    open func reloadData() {
        counts = nil
        for key in Array(shown.keys) { drop(key) }
        chosen = []
        (collectionViewLayout as? _KnownLayout)?.measured = [:]
        layoutChanged()
    }

    // MARK: Views

    private var cellTypes: [String: UICollectionViewCell.Type] = [:],
        edgeTypes: [String: UICollectionReusableView.Type] = [:]
    private var spare: [String: [UICollectionReusableView]] = [:]
    open func register(_ type: AnyClass?, forCellWithReuseIdentifier id: String) {
        cellTypes[id] = type as? UICollectionViewCell.Type
    }
    open func register(_ type: AnyClass?, forSupplementaryViewOfKind kind: String, withReuseIdentifier id: String) {
        edgeTypes["\(kind) \(id)"] = type as? UICollectionReusableView.Type
    }
    /// Takes a view that is no longer used, or makes one.
    func view<T: UICollectionReusableView>(_ type: T.Type, _ id: String, _ kind: String?, _ path: IndexPath) -> T {
        let view: T
        if let old = spare["\(kind ?? "") \(id)"]?.popLast() as? T {
            old.prepareForReuse()
            view = old
        } else {
            view = CellMaker.plain(type)
            (view.reuseIdentifier, view.kind) = (id, kind)
        }
        (view as? UICollectionViewListCell)?.join(self, list(path.section), kind)
        return view
    }
    open func dequeueReusableCell(withReuseIdentifier id: String, for path: IndexPath) -> UICollectionViewCell {
        if cellTypes[id] == nil { Host.warn("No cell is registered for “\(id)”") }
        return view(cellTypes[id] ?? UICollectionViewCell.self, id, nil, path)
    }
    open func dequeueReusableSupplementaryView(
        ofKind kind: String, withReuseIdentifier id: String, for path: IndexPath
    ) -> UICollectionReusableView {
        if edgeTypes["\(kind) \(id)"] == nil { Host.warn("No view is registered for “\(id)”") }
        return view(edgeTypes["\(kind) \(id)"] ?? UICollectionReusableView.self, id, kind, path)
    }

    private final class Shown {
        let view: UICollectionReusableView
        var place: UICollectionViewLayoutAttributes, isTold = false, isMeasured = false
        init(_ view: UICollectionReusableView, _ place: UICollectionViewLayoutAttributes) {
            (self.view, self.place) = (view, place)
        }
    }
    private var shown: [ElementKey: Shown] = [:]
    private func make(_ place: UICollectionViewLayoutAttributes) -> Shown? {
        let path = place.indexPath
        let view: UICollectionReusableView
        switch place.representedElementCategory {
        case .cell:
            guard let dataSource else { return nil }
            let cell = dataSource.collectionView(self, cellForItemAt: path)
            cell.isSelected = chosen.contains(path)
            cell.collection = self
            view = cell
        case .supplementaryView:
            guard let dataSource, let kind = place.representedElementKind else { return nil }
            view = dataSource.collectionView(self, viewForSupplementaryElementOfKind: kind, at: path)
        case .decorationView:
            guard let type = collectionViewLayout.decorations[place.representedElementKind ?? ""] else { return nil }
            view = CellMaker.plain(type)
        }
        return Shown(view, place)
    }
    private func drop(_ key: ElementKey) {
        guard let one = shown.removeValue(forKey: key) else { return }
        if one.isTold { tellGone(one, key) }
        one.view.removeFromSuperview()
        (one.view as? UICollectionViewCell)?.collection = nil
        if let id = one.view.reuseIdentifier { spare["\(one.view.kind ?? "") \(id)", default: []].append(one.view) }
    }
    private func tellGone(_ one: Shown, _ key: ElementKey) {
        one.isTold = false
        if let cell = one.view as? UICollectionViewCell, key.kind == nil {
            delegate?.collectionView(self, didEndDisplaying: cell, forItemAt: key.path)
        } else if let kind = key.kind {
            delegate?.collectionView(
                self, didEndDisplayingSupplementaryView: one.view, forElementOfKind: kind, at: key.path)
        }
    }
    override func insideChanged() {
        for one in shown.values { one.isMeasured = false }
        super.insideChanged()
    }

    // MARK: Layout

    private var isPrepared = false, preparedSize = CGSize.zero
    func layoutChanged() {
        isPrepared = false
        setNeedsLayout()
    }
    private func prepare() {
        guard !isPrepared || preparedSize != placed.size else { return }
        (isPrepared, preparedSize) = (true, placed.size)
        _ = load()
        collectionViewLayout.prepare()
        contentSize = collectionViewLayout.collectionViewContentSize
    }
    /// What has views: what is seen, and half as much around it.
    private var filled = CGRect.null
    private var known: _KnownLayout? { collectionViewLayout as? _KnownLayout }

    open override func layoutSubviews() {
        super.layoutSubviews()
        guard placed.width > 0, placed.height > 0 else { return }
        prepare()
        // What views ask for differs from what was guessed, so others may come into sight.
        for _ in 0..<20 {
            filled = bounds.insetBy(dx: -placed.width / 2, dy: -placed.height / 2)
            fill()
            guard measure() else { break }
            let first = topmost()
            isPrepared = false
            prepare()
            // What is above grows up, so that what is seen stays.
            if let first, let now = collectionViewLayout.layoutAttributesForItem(at: first.path),
                now.frame.minY != first.y
            {
                contentOffset.y += now.frame.minY - first.y
            }
        }
        placeRooms()
        for (key, one) in shown { put(one, key) }
        order()
        backgroundView?.frame = bounds
        placeGround()
        tellSeen()
    }
    /// The first cell on the screen, once content was scrolled.
    private func topmost() -> (path: IndexPath, y: CGFloat)? {
        guard contentOffset.y > -adjustedContentInset.top else { return nil }
        return shown.filter { $0.key.kind == nil && $0.value.place.frame.minY >= contentOffset.y }
            .map { ($0.key.path, $0.value.place.frame.minY) }.min { $0.1 < $1.1 }
    }
    private func fill() {
        var gone = Set(shown.keys)
        for place in collectionViewLayout.layoutAttributesForElements(in: filled) ?? [] where !place.isHidden {
            if place.representedElementCategory == .cell, let across = across(place.indexPath.section) {
                let (x, wide) = (rooms[place.indexPath.section]?.contentOffset.x ?? 0, placed.width)
                guard across.frame.intersects(filled), place.frame.maxX > x - wide / 2,
                    place.frame.minX < x + wide * 1.5
                else { continue }
            }
            let key = place.key
            gone.remove(key)
            if let one = shown[key] {
                one.place = place
            } else if let one = make(place) {
                shown[key] = one
                // Behind indicators and headers. `order` sorts them.
                room(key).addSubview(one.view)
            }
        }
        for key in gone { drop(key) }
    }
    /// Asks views how large they like to be. True if the layout has to think again.
    private func measure() -> Bool {
        var isNew = false
        for (key, one) in shown where !one.isMeasured {
            one.isMeasured = true
            if let known {
                let open = known.leavesOpen(key)
                guard open.width || open.height else { continue }
                let size = one.view.size(for: one.place, open)
                if known.measured[key] != size {
                    known.measured[key] = size
                    isNew = true
                }
            } else {
                let old = one.place.copy() as! UICollectionViewLayoutAttributes
                let new = one.view.preferredLayoutAttributesFitting(old)
                if collectionViewLayout.shouldInvalidateLayout(
                    forPreferredLayoutAttributes: new, withOriginalAttributes: one.place)
                {
                    isNew = true
                }
            }
        }
        return isNew
    }
    private func put(_ one: Shown, _ key: ElementKey) {
        var place = one.place
        if let effect = effects[key] { place = effect }
        let origin = key.kind == nil ? across(key.path.section)?.frame.origin ?? .zero : .zero
        let view = one.view
        if let cell = view as? UICollectionViewListCell { cell.ends = ends(key) }
        view.apply(place)
        view.transform = .identity
        let frame = CGRect(
            x: place.center.x - place.size.width / 2 - origin.x, y: place.center.y - place.size.height / 2 - origin.y,
            width: place.size.width, height: place.size.height)
        // Rows that meet between two pixels would let some of the collection through.
        view.frame = list(key.path.section) == nil ? frame : frame.onPixels(of: CGFloat(Renderer.shared.scale))
        view.transform = place.transform
        if view.alpha != place.alpha { view.alpha = place.alpha }
    }
    private func order() {
        let sorted = shown.sorted {
            let (a, b) = ($0.value.place, $1.value.place)
            if a.zIndex != b.zIndex { return a.zIndex < b.zIndex }
            return (a.indexPath, a.representedElementKind ?? "") < (b.indexPath, b.representedElementKind ?? "")
        }
        var groups: [(UIView, [UIView])] = []
        for (key, one) in sorted {
            let room = room(key)
            if let at = groups.firstIndex(where: { $0.0 === room }) {
                groups[at].1.append(one.view)
            } else {
                groups.append((room, [one.view]))
            }
        }
        for (room, views) in groups where room.subviews.filter({ $0 is UICollectionReusableView }) != views {
            for view in views { room.bringSubviewToFront(view) }
        }
    }
    override var laysOutOnScroll: Bool {
        !filled.contains(bounds) || backgroundView != nil || ground != nil || known?.hasPins == true || !isPrepared
    }
    override func moved() {
        super.moved()
        if let open { open.close() }
        if collectionViewLayout.shouldInvalidateLayout(forBoundsChange: bounds) {
            collectionViewLayout.invalidateLayout(
                with: collectionViewLayout.invalidationContext(forBoundsChange: bounds))
        }
        tellSeen()
    }
    override func resting(_ to: CGPoint, _ velocity: CGPoint) -> CGPoint {
        collectionViewLayout.targetContentOffset(forProposedContentOffset: to, withScrollingVelocity: velocity)
    }

    // MARK: Sections that scroll across

    private var rooms: [Int: AcrossRoom] = [:], effects: [ElementKey: UICollectionViewLayoutAttributes] = [:]
    private func across(_ s: Int) -> _KnownLayout.Across? {
        guard let known, known.parts.indices.contains(s) else { return nil }
        return known.parts[s].across
    }
    /// The view that cells of a section are in.
    private func room(_ key: ElementKey) -> UIView {
        guard key.kind == nil, let across = across(key.path.section) else { return self }
        if let room = rooms[key.path.section] { return room }
        let room = AcrossRoom()
        room.changed = { [weak self] in self?.setNeedsLayout() }
        rooms[key.path.section] = room
        addSubview(room)
        room.take(across)
        return room
    }
    private func placeRooms() {
        effects = [:]
        for (s, room) in rooms {
            guard let across = across(s) else {
                room.removeFromSuperview()
                rooms[s] = nil
                continue
            }
            room.take(across)
            guard let sections = (known as? UICollectionViewCompositionalLayout)?.sections,
                sections.indices.contains(s),
                let handler = sections[s].visibleItemsInvalidationHandler
            else { continue }
            let items = shown.filter { $0.key.kind == nil && $0.key.path.section == s }
                .sorted { $0.key.path < $1.key.path }.map { $0.value.place.copy() as! UICollectionViewLayoutAttributes }
            handler(items, room.contentOffset, LayoutRoom(placed.size, traitCollection))
            for item in items { effects[item.key] = item }
        }
    }

    // MARK: Lists

    /// Behind the rows of a list, over the collection's own color.
    private var ground: UIView?
    private func list(_ s: Int) -> UICollectionLayoutListConfiguration? {
        guard let sections = (known as? UICollectionViewCompositionalLayout)?.sections, sections.indices.contains(s)
        else {
            return nil
        }
        return sections[s].list
    }
    private func placeGround() {
        guard let list = list(0) else {
            ground?.removeFromSuperview()
            return ground = nil
        }
        let view = ground ?? UIView()
        if ground == nil {
            ground = view
            insertSubview(view, at: 0)
        }
        view.isUserInteractionEnabled = false
        view.backgroundColor = list.ground
        view.frame = bounds
    }
    private func ends(_ key: ElementKey) -> RowBack.Ends {
        guard let list = list(key.path.section), key.kind == nil else { return RowBack.Ends() }
        let count = numberOfItems(inSection: key.path.section)
        return RowBack.Ends(
            isFirst: key.path.item == 0, isLast: key.path.item == count - 1, isBeforeFooter: list.footerMode != .none)
    }
    private weak var open: UICollectionViewListCell?
    func opened(_ cell: UICollectionViewListCell?, was old: UICollectionViewListCell) {
        if let cell {
            if open !== cell { open?.close() }
            open = cell
        } else if open === old {
            open = nil
        }
    }
    func swipes(for cell: UICollectionViewCell) -> (leading: [UIContextualAction], trailing: [UIContextualAction]) {
        guard let path = indexPath(for: cell), let list = list(path.section) else { return ([], []) }
        return (
            list.leadingSwipeActionsConfigurationProvider?(path)?.actions ?? [],
            list.trailingSwipeActionsConfigurationProvider?(path)?.actions ?? []
        )
    }
    open var isEditing = false {
        didSet { for one in shown.values { (one.view as? UICollectionViewListCell)?.isEditing = isEditing } }
    }

    // MARK: What is seen

    private func isSeen(_ one: Shown, _ key: ElementKey) -> Bool {
        guard one.place.representedElementCategory == .cell, let room = rooms[key.path.section] else {
            return one.place.frame.intersects(bounds)
        }
        return room.frame.intersects(bounds) && one.view.frame.intersects(room.bounds)
    }
    private func tellSeen() {
        guard window != nil else { return }
        for (key, one) in shown.sorted(by: { $0.key.path < $1.key.path }) {
            let isSeen = isSeen(one, key)
            if isSeen, !one.isTold {
                one.isTold = true
                if let cell = one.view as? UICollectionViewCell, key.kind == nil {
                    delegate?.collectionView(self, willDisplay: cell, forItemAt: key.path)
                } else if let kind = key.kind {
                    delegate?.collectionView(
                        self, willDisplaySupplementaryView: one.view, forElementKind: kind, at: key.path)
                }
            } else if !isSeen, one.isTold {
                tellGone(one, key)
            }
        }
    }
    open var indexPathsForVisibleItems: [IndexPath] {
        layoutIfNeeded()
        return shown.filter { $0.key.kind == nil && isSeen($0.value, $0.key) }.map(\.key.path).sorted()
    }
    open var visibleCells: [UICollectionViewCell] { indexPathsForVisibleItems.compactMap(cellForItem(at:)) }
    open func cellForItem(at path: IndexPath) -> UICollectionViewCell? {
        shown[ElementKey(kind: nil, path: path)]?.view as? UICollectionViewCell
    }
    open func indexPath(for cell: UICollectionViewCell) -> IndexPath? {
        shown.first { $0.value.view === cell && $0.key.kind == nil }?.key.path
    }
    open func supplementaryView(forElementKind kind: String, at path: IndexPath) -> UICollectionReusableView? {
        shown[ElementKey(kind: kind, path: path)]?.view
    }
    open func visibleSupplementaryViews(ofKind kind: String) -> [UICollectionReusableView] {
        indexPathsForVisibleSupplementaryElements(ofKind: kind).compactMap {
            supplementaryView(forElementKind: kind, at: $0)
        }
    }
    open func indexPathsForVisibleSupplementaryElements(ofKind kind: String) -> [IndexPath] {
        layoutIfNeeded()
        return shown.filter { $0.key.kind == kind && isSeen($0.value, $0.key) }.map(\.key.path).sorted()
    }
    open func indexPathForItem(at p: CGPoint) -> IndexPath? {
        layoutIfNeeded()
        return shown.first { key, one in
            let from = rooms[key.path.section]
            return key.kind == nil && one.view.frame.contains(from.map { convert(p, to: $0) } ?? p)
        }?.key.path
    }
    open func layoutAttributesForItem(at path: IndexPath) -> UICollectionViewLayoutAttributes? {
        prepare()
        return collectionViewLayout.layoutAttributesForItem(at: path)
    }
    open func layoutAttributesForSupplementaryElement(
        ofKind kind: String, at path: IndexPath
    ) -> UICollectionViewLayoutAttributes? {
        prepare()
        return collectionViewLayout.layoutAttributesForSupplementaryView(ofKind: kind, at: path)
    }

    open func scrollToItem(at path: IndexPath, at position: ScrollPosition, animated: Bool) {
        layoutIfNeeded()
        // Sizes on the way there were only guessed. Going there twice finds the exact place.
        for _ in 0..<2 {
            guard let place = collectionViewLayout.layoutAttributesForItem(at: path)?.frame else { return }
            func to(
                _ low: CGFloat, _ high: CGFloat, _ now: CGFloat, _ room: CGFloat, _ before: CGFloat, _ after: CGFloat,
                _ whole: CGFloat, _ start: ScrollPosition, _ middle: ScrollPosition, _ end: ScrollPosition
            ) -> CGFloat {
                let (first, last) = (low - before, high - room + after)
                let to =
                    position.contains(start)
                    ? first
                    : position.contains(middle)
                        ? (low + high) / 2 - (room - before - after) / 2 - before
                        : position.contains(end) ? last : now > first ? first : now < last ? last : now
                return max(-before, min(to, max(-before, whole + after - room)))
            }
            if let across = across(path.section), let room = rooms[path.section] {
                let x = to(
                    place.minX, place.maxX, room.contentOffset.x, placed.width, 0, 0, across.width, .left,
                    .centeredHorizontally, .right)
                room.setContentOffset(CGPoint(x: x, y: 0), animated: animated)
            }
            let (now, i) = (contentOffset, adjustedContentInset)
            let new = CGPoint(
                x: across(path.section) != nil
                    ? now.x
                    : to(
                        place.minX, place.maxX, now.x, placed.width, i.left, i.right, contentSize.width, .left,
                        .centeredHorizontally, .right),
                y: to(
                    place.minY, place.maxY, now.y, placed.height, i.top, i.bottom, contentSize.height, .top,
                    .centeredVertically, .bottom))
            if animated { return setContentOffset(new, animated: true) }
            contentOffset = new
            setNeedsLayout()
            layoutIfNeeded()
        }
    }

    // MARK: Selection

    open var allowsSelection = true, allowsMultipleSelection = false, allowsSelectionDuringEditing = false,
        allowsMultipleSelectionDuringEditing = false
    private var chosen: Set<IndexPath> = []
    private var takesSeveral: Bool { isEditing ? allowsMultipleSelectionDuringEditing : allowsMultipleSelection }
    open var indexPathsForSelectedItems: [IndexPath]? { chosen.sorted() }
    private func set(_ path: IndexPath, _ on: Bool) {
        if on { chosen.insert(path) } else { chosen.remove(path) }
        cellForItem(at: path)?.isSelected = on
    }
    open func selectItem(at path: IndexPath?, animated: Bool, scrollPosition: ScrollPosition) {
        if !takesSeveral || path == nil { for old in chosen where old != path { set(old, false) } }
        guard let path else { return }
        set(path, true)
        if scrollPosition != [] { scrollToItem(at: path, at: scrollPosition, animated: animated) }
    }
    open func deselectItem(at path: IndexPath, animated: Bool) { set(path, false) }

    func pressed(_ cell: UICollectionViewCell, _ on: Bool) -> Bool {
        guard let path = indexPath(for: cell) else { return false }
        if on {
            guard delegate?.collectionView(self, shouldHighlightItemAt: path) ?? true else { return false }
            cell.isHighlighted = true
            delegate?.collectionView(self, didHighlightItemAt: path)
        } else {
            cell.isHighlighted = false
            delegate?.collectionView(self, didUnhighlightItemAt: path)
        }
        return true
    }
    func tapped(_ cell: UICollectionViewCell) {
        if let open { return open.close() }
        guard isEditing ? allowsSelectionDuringEditing || allowsMultipleSelectionDuringEditing : allowsSelection,
            let path = indexPath(for: cell)
        else { return }
        if chosen.contains(path), takesSeveral {
            guard delegate?.collectionView(self, shouldDeselectItemAt: path) ?? true else { return }
            set(path, false)
            delegate?.collectionView(self, didDeselectItemAt: path)
            return
        }
        guard delegate?.collectionView(self, shouldSelectItemAt: path) ?? true else { return }
        if !takesSeveral {
            for old in chosen.sorted() {
                set(old, false)
                delegate?.collectionView(self, didDeselectItemAt: old)
            }
        }
        set(path, true)
        delegate?.collectionView(self, didSelectItemAt: path)
        delegate?.collectionView(self, performPrimaryActionForItemAt: path)
    }

    // MARK: Changes

    private var changes: ListOrder.Changes?
    open func performBatchUpdates(_ updates: (() -> Void)?, completion: ((Bool) -> Void)? = nil) {
        change { _ in updates?() }
        completion?(true)
    }
    private func change(_ body: (inout ListOrder.Changes) -> Void) {
        let isOuter = changes == nil
        let before = load()
        var all = changes ?? ListOrder.Changes()
        changes = all
        body(&all)
        if isOuter {
            // The updates of the app came in between.
            let inner = changes!
            changes = nil
            finish(all.isEmpty ? inner : all, before)
        } else {
            changes = all
        }
    }
    private func finish(_ all: ListOrder.Changes, _ before: [Int]) {
        var order = ListOrder(before)
        order.apply(all)
        counts = nil
        let after = load()
        for s in order.sections.indices where s < after.count {
            let isStale = order.sections[s].old.map(all.staleSections.contains) ?? order.sections[s].rows.isEmpty
            if isStale { order.sections[s].rows = Array(repeating: nil, count: after[s]) }
        }
        guard order.sections.map(\.rows.count) == after else {
            // UIKit ends the app here.
            Host.warn("The data has \(after) items, but \(order.sections.map(\.rows.count)) follow from the updates")
            return reloadData()
        }
        rearrange(order, stale: all.staleRows, isAnimated: true)
    }
    open func insertItems(at paths: [IndexPath]) { change { $0.newRows += paths } }
    open func deleteItems(at paths: [IndexPath]) { change { $0.goneRows += paths } }
    open func reloadItems(at paths: [IndexPath]) { change { $0.staleRows.formUnion(paths) } }
    open func reconfigureItems(at paths: [IndexPath]) { change { $0.staleRows.formUnion(paths) } }
    open func moveItem(at path: IndexPath, to new: IndexPath) { change { $0.movedRows.append((path, new)) } }
    open func insertSections(_ all: IndexSet) { change { $0.newSections.formUnion(all) } }
    open func deleteSections(_ all: IndexSet) { change { $0.goneSections.formUnion(all) } }
    open func reloadSections(_ all: IndexSet) { change { $0.staleSections.formUnion(all) } }

    /// Cells that stay move to their new places.
    func rearrange(_ order: ListOrder, stale: Set<IndexPath>, isAnimated: Bool) {
        guard placed.width > 0, window != nil else { return reloadData() }
        func run() {
            var new: [IndexPath: IndexPath] = [:]
            var sections: [Int: Int] = [:]
            for (s, section) in order.sections.enumerated() {
                if let old = section.old { sections[old] = s }
                for (i, path) in section.rows.enumerated() {
                    if let path { new[path] = IndexPath(item: i, section: s) }
                }
            }
            func moved(_ key: ElementKey) -> ElementKey? {
                if key.kind != nil, key.path.item == 0 {
                    return sections[key.path.section].map {
                        ElementKey(kind: key.kind, path: IndexPath(item: 0, section: $0))
                    }
                }
                return stale.contains(key.path) ? nil : new[key.path].map { ElementKey(kind: key.kind, path: $0) }
            }
            for key in Array(shown.keys) where moved(key) == nil { drop(key) }
            shown = Dictionary(uniqueKeysWithValues: shown.map { (moved($0)!, $1) })
            chosen = Set(chosen.compactMap { new[$0] })
            if let known {
                known.measured = Dictionary(
                    known.measured.compactMap { key, size in moved(key).map { ($0, size) } }, uniquingKeysWith: { $1 })
            }
            for one in shown.values { one.isMeasured = false }
            counts = nil
            layoutChanged()
            layoutIfNeeded()
        }
        if isAnimated { UIView.animate(withDuration: 0.3, animations: run) } else { run() }
    }
}

/// Holds the cells of a section that scrolls across.
private final class AcrossRoom: UIScrollView, UIScrollViewDelegate {
    var changed: () -> Void = {}
    private var across: _KnownLayout.Across?
    init() {
        super.init(frame: .zero)
        hears = self
        clipsToBounds = false
        contentInsetAdjustmentBehavior = .never
        showsHorizontalScrollIndicator = false
    }
    required init?(coder: NSCoder) { nil }
    func take(_ new: _KnownLayout.Across) {
        let isFirst = across == nil
        across = new
        frame = new.frame
        contentSize = CGSize(width: new.width, height: new.frame.height)
        alwaysBounceHorizontal = true
        isPagingEnabled = new.behavior == .paging
        guard new.behavior == .groupPagingCentered, let first = new.groups.first, let last = new.groups.last else {
            return
        }
        contentInset = UIEdgeInsets(
            left: max(0, new.frame.width / 2 - first.midX), right: max(0, new.frame.width / 2 - (new.width - last.midX))
        )
        if isFirst { contentOffset.x = -contentInset.left }
    }
    func scrollViewDidScroll(_ scrollView: UIScrollView) { changed() }
    override func resting(_ to: CGPoint, _ velocity: CGPoint) -> CGPoint {
        guard let across, !across.groups.isEmpty else { return to }
        let isCentered = across.behavior == .groupPagingCentered
        let stops = across.groups.map {
            isCentered ? $0.midX - across.frame.width / 2 : $0.minX - across.groups[0].minX
        }
        func nearest(_ x: CGFloat) -> Int { stops.indices.min { abs(stops[$0] - x) < abs(stops[$1] - x) }! }
        switch across.behavior {
        case .none, .continuous, .paging: return to
        case .continuousGroupLeadingBoundary: return CGPoint(x: stops[nearest(to.x)], y: to.y)
        case .groupPaging, .groupPagingCentered:
            // One group at most.
            let now = nearest(contentOffset.x)
            let next =
                velocity.x > 0.3
                ? stops.firstIndex { $0 > contentOffset.x + 1 } ?? now
                : velocity.x < -0.3 ? stops.lastIndex { $0 < contentOffset.x - 1 } ?? now : now
            return CGPoint(x: stops[next], y: to.y)
        }
    }
}

@MainActor @preconcurrency public protocol UICollectionViewDataSource: AnyObject {
    func collectionView(_ collectionView: UICollectionView, numberOfItemsInSection section: Int) -> Int
    func collectionView(_ collectionView: UICollectionView, cellForItemAt indexPath: IndexPath) -> UICollectionViewCell
    func numberOfSections(in collectionView: UICollectionView) -> Int
    func collectionView(
        _ collectionView: UICollectionView, viewForSupplementaryElementOfKind kind: String, at indexPath: IndexPath
    ) -> UICollectionReusableView
    func collectionView(_ collectionView: UICollectionView, canMoveItemAt indexPath: IndexPath) -> Bool
    func collectionView(_ collectionView: UICollectionView, moveItemAt source: IndexPath, to destination: IndexPath)
}
extension UICollectionViewDataSource {
    public func numberOfSections(in collectionView: UICollectionView) -> Int { 1 }
    public func collectionView(
        _ collectionView: UICollectionView, viewForSupplementaryElementOfKind kind: String, at indexPath: IndexPath
    ) -> UICollectionReusableView { UICollectionReusableView() }
    public func collectionView(_ collectionView: UICollectionView, canMoveItemAt indexPath: IndexPath) -> Bool { false }
    public func collectionView(
        _ collectionView: UICollectionView, moveItemAt source: IndexPath, to destination: IndexPath
    ) {}
}
/// The preview has no use for early hints, so it never gives any.
@MainActor @preconcurrency public protocol UICollectionViewDataSourcePrefetching: AnyObject {
    func collectionView(_ collectionView: UICollectionView, prefetchItemsAt indexPaths: [IndexPath])
}

@MainActor @preconcurrency public protocol UICollectionViewDelegate: UIScrollViewDelegate {
    func collectionView(_ collectionView: UICollectionView, shouldHighlightItemAt indexPath: IndexPath) -> Bool
    func collectionView(_ collectionView: UICollectionView, didHighlightItemAt indexPath: IndexPath)
    func collectionView(_ collectionView: UICollectionView, didUnhighlightItemAt indexPath: IndexPath)
    func collectionView(_ collectionView: UICollectionView, shouldSelectItemAt indexPath: IndexPath) -> Bool
    func collectionView(_ collectionView: UICollectionView, shouldDeselectItemAt indexPath: IndexPath) -> Bool
    func collectionView(_ collectionView: UICollectionView, didSelectItemAt indexPath: IndexPath)
    func collectionView(_ collectionView: UICollectionView, didDeselectItemAt indexPath: IndexPath)
    func collectionView(_ collectionView: UICollectionView, performPrimaryActionForItemAt indexPath: IndexPath)
    func collectionView(
        _ collectionView: UICollectionView, willDisplay cell: UICollectionViewCell, forItemAt indexPath: IndexPath)
    func collectionView(
        _ collectionView: UICollectionView, didEndDisplaying cell: UICollectionViewCell, forItemAt indexPath: IndexPath)
    func collectionView(
        _ collectionView: UICollectionView, willDisplaySupplementaryView view: UICollectionReusableView,
        forElementKind elementKind: String, at indexPath: IndexPath)
    func collectionView(
        _ collectionView: UICollectionView, didEndDisplayingSupplementaryView view: UICollectionReusableView,
        forElementOfKind elementKind: String, at indexPath: IndexPath)
}
extension UICollectionViewDelegate {
    public func collectionView(_ c: UICollectionView, shouldHighlightItemAt indexPath: IndexPath) -> Bool { true }
    public func collectionView(_ c: UICollectionView, didHighlightItemAt indexPath: IndexPath) {}
    public func collectionView(_ c: UICollectionView, didUnhighlightItemAt indexPath: IndexPath) {}
    public func collectionView(_ c: UICollectionView, shouldSelectItemAt indexPath: IndexPath) -> Bool { true }
    public func collectionView(_ c: UICollectionView, shouldDeselectItemAt indexPath: IndexPath) -> Bool { true }
    public func collectionView(_ c: UICollectionView, didSelectItemAt indexPath: IndexPath) {}
    public func collectionView(_ c: UICollectionView, didDeselectItemAt indexPath: IndexPath) {}
    public func collectionView(_ c: UICollectionView, performPrimaryActionForItemAt indexPath: IndexPath) {}
    public func collectionView(
        _ c: UICollectionView, willDisplay cell: UICollectionViewCell, forItemAt indexPath: IndexPath
    ) {}
    public func collectionView(
        _ c: UICollectionView, didEndDisplaying cell: UICollectionViewCell, forItemAt indexPath: IndexPath
    ) {}
    public func collectionView(
        _ c: UICollectionView, willDisplaySupplementaryView view: UICollectionReusableView,
        forElementKind elementKind: String, at indexPath: IndexPath
    ) {}
    public func collectionView(
        _ c: UICollectionView, didEndDisplayingSupplementaryView view: UICollectionReusableView,
        forElementOfKind elementKind: String, at indexPath: IndexPath
    ) {}
}
