/// Rows in sections. Only those on the screen, and a few around them, have cells. Specified in
/// Specs/Platform/UIKitTables.md.
@MainActor @preconcurrency open class UITableView: UIScrollView, ListReordering {
    public enum Style: Int, Sendable { case plain, grouped, insetGrouped }
    public enum ScrollPosition: Int, Sendable { case none, top, middle, bottom }
    /// The preview fades rows for all of these.
    public enum RowAnimation: Int, Sendable { case fade, right, left, top, bottom, none, middle, automatic = 100 }
    public nonisolated static let automaticDimension: CGFloat = -1
    public nonisolated static let indexSearch = "{search}"

    public let style: Style
    public weak var delegate: (any UITableViewDelegate)? {
        get { hears as? any UITableViewDelegate }
        set {
            hears = newValue
            setNeedsLoad()
        }
    }
    public weak var dataSource: (any UITableViewDataSource)? { didSet { setNeedsLoad() } }
    open weak var prefetchDataSource: (any UITableViewDataSourcePrefetching)?
    open var isPrefetchingEnabled = true

    public init(frame: CGRect, style: Style) {
        self.style = style
        super.init(frame: frame)
        alwaysBounceVertical = true
        backgroundColor = style == .plain ? .systemBackground : .systemGroupedBackground
    }
    public convenience override init(frame: CGRect) { self.init(frame: frame, style: .plain) }
    public required init?(coder: NSCoder) { nil }

    // MARK: Settings

    open var rowHeight = automaticDimension { didSet { setNeedsLoad() } }
    open var estimatedRowHeight = automaticDimension, estimatedSectionHeaderHeight = automaticDimension,
        estimatedSectionFooterHeight = automaticDimension
    open var sectionHeaderHeight = automaticDimension { didSet { setNeedsLoad() } }
    open var sectionFooterHeight = automaticDimension { didSet { setNeedsLoad() } }
    open var sectionHeaderTopPadding = automaticDimension { didSet { setNeedsLoad() } }
    open var separatorStyle = UITableViewCell.SeparatorStyle.singleLine { didSet { restyle() } }
    open var separatorColor: UIColor? { didSet { restyle() } }
    var ownSeparatorInset: UIEdgeInsets? { didSet { restyle() } }
    open var separatorInset: UIEdgeInsets {
        get { ownSeparatorInset ?? UIEdgeInsets(top: 0, left: sides, bottom: 0, right: 0) }
        set { ownSeparatorInset = newValue }
    }
    open var cellLayoutMarginsFollowReadableWidth = false, selectionFollowsFocus = false,
        remembersLastFocusedIndexPath = false
    open var allowsSelection = true, allowsMultipleSelection = false, allowsSelectionDuringEditing = false,
        allowsMultipleSelectionDuringEditing = false, dragInteractionEnabled = true
    open var backgroundView: UIView? {
        didSet {
            oldValue?.removeFromSuperview()
            if let backgroundView { insertSubview(backgroundView, at: 0) }
            setNeedsLayout()
        }
    }
    open var tableHeaderView: UIView? { didSet { swap(oldValue, tableHeaderView) } }
    open var tableFooterView: UIView? { didSet { swap(oldValue, tableFooterView) } }
    private func swap(_ old: UIView?, _ new: UIView?) {
        if old !== new { old?.removeFromSuperview() }
        if let new { addSubview(new) }
        setNeedsLayout()
    }
    private func restyle() {
        setNeedsLayout()
        for row in sections.flatMap(\.rows) { row.cell?.setNeedsLayout() }
    }

    // MARK: Rows

    private final class Row {
        var height: CGFloat, isMeasured = false, cell: UITableViewCell?, isSelected = false, y: CGFloat = 0
        init(_ height: CGFloat) { self.height = height }
    }
    /// A header or a footer.
    private struct Edge {
        var height: CGFloat = 0, pad: CGFloat = 0, title: String?, view: UIView?, y: CGFloat = 0
        var isAsked = false
    }
    private final class Section {
        var rows: [Row] = [], header = Edge(), footer = Edge(), end: CGFloat = 0
    }
    private var sections: [Section] = [], isLoaded = false
    private func setNeedsLoad() {
        isLoaded = false
        setNeedsLayout()
    }
    private func row(_ path: IndexPath) -> Row? {
        load()
        guard sections.indices.contains(path.section), sections[path.section].rows.indices.contains(path.row) else {
            return nil
        }
        return sections[path.section].rows[path.row]
    }
    private func estimate(_ path: IndexPath) -> Row {
        let given = delegate?.tableView(self, heightForRowAt: path) ?? rowHeight
        let row = Row(given >= 0 ? given : estimatedRowHeight > 0 ? estimatedRowHeight : 52)
        row.isMeasured = given >= 0
        return row
    }
    /// Asks how many rows there are. Everything else comes when it is needed.
    private func load() {
        guard !isLoaded else { return }
        isLoaded = true
        for row in sections.flatMap(\.rows) { drop(row) }
        for section in sections {
            for view in [section.header.view, section.footer.view] { view?.removeFromSuperview() }
        }
        guard let dataSource else { return sections = [] }
        sections = (0..<max(0, dataSource.numberOfSections(in: self))).map { s in
            let section = Section()
            section.rows = (0..<max(0, dataSource.tableView(self, numberOfRowsInSection: s))).map {
                estimate(IndexPath(row: $0, section: s))
            }
            return section
        }
    }
    open func reloadData() {
        setNeedsLoad()
        delegate?.scrollViewDidScroll(self)
    }
    open var numberOfSections: Int {
        load()
        return sections.count
    }
    open func numberOfRows(inSection s: Int) -> Int {
        load()
        return sections.indices.contains(s) ? sections[s].rows.count : 0
    }

    // MARK: Cells

    private var rowTypes: [String: UITableViewCell.Type] = [:],
        edgeTypes: [String: UITableViewHeaderFooterView.Type] = [:]
    private var spareRows: [String: [UITableViewCell]] = [:]
    open func register(_ type: AnyClass?, forCellReuseIdentifier id: String) {
        rowTypes[id] = type as? UITableViewCell.Type
    }
    open func register(_ type: AnyClass?, forHeaderFooterViewReuseIdentifier id: String) {
        edgeTypes[id] = type as? UITableViewHeaderFooterView.Type
    }
    open func dequeueReusableCell(withIdentifier id: String) -> UITableViewCell? {
        if let spare = spareRows[id]?.popLast() {
            spare.prepareForReuse()
            return spare
        }
        return rowTypes[id].map { CellMaker.row($0, id) }
    }
    open func dequeueReusableCell(withIdentifier id: String, for path: IndexPath) -> UITableViewCell {
        if let cell = dequeueReusableCell(withIdentifier: id) { return cell }
        Host.warn("No cell is registered for “\(id)”")
        return UITableViewCell(style: .default, reuseIdentifier: id)
    }
    open func dequeueReusableHeaderFooterView(withIdentifier id: String) -> UITableViewHeaderFooterView? {
        edgeTypes[id].map { CellMaker.edge($0, id) }
    }
    /// Takes the cell away from a row, to be used for another one.
    private func drop(_ row: Row) {
        guard let cell = row.cell else { return }
        row.cell = nil
        if seen.remove(ObjectIdentifier(cell)) != nil, let path = lastPaths[ObjectIdentifier(cell)] {
            delegate?.tableView(self, didEndDisplaying: cell, forRowAt: path)
        }
        cell.removeFromSuperview()
        cell.table = nil
        if let id = cell.reuseIdentifier { spareRows[id, default: []].append(cell) }
    }
    private func fill(_ row: Row, _ path: IndexPath) {
        guard row.cell == nil, let dataSource else { return }
        let cell = dataSource.tableView(self, cellForRowAt: path)
        cell.table = self
        cell.sides = sides
        cell.editingStyle = isEditing ? editing(path) : .none
        if cell.isEditing != isEditing { cell.setEditing(isEditing, animated: false) }
        cell.setSelected(row.isSelected, animated: false)
        row.cell = cell
        // Below the headers that stay.
        insertSubview(cell, at: backgroundView == nil ? 0 : 1)
        measure(row)
    }
    private func measure(_ row: Row) {
        guard let cell = row.cell, let path = indexPath(for: cell) else { return }
        let given = delegate?.tableView(self, heightForRowAt: path) ?? rowHeight
        row.height = given >= 0 ? given : cell.height(width: placed.width - 2 * outer)
        row.isMeasured = true
    }
    /// A cell has another size by now.
    override func insideChanged() {
        for row in sections.flatMap(\.rows) where row.cell != nil { row.isMeasured = false }
        super.insideChanged()
    }

    // MARK: Places

    /// The space beside the rows, and beside what is in them.
    private var outer: CGFloat { style == .insetGrouped ? 16 : 0 }
    private var sides: CGFloat { style == .insetGrouped ? 20 : 16 }
    private func frame(_ row: Row) -> CGRect {
        // Neighbors that meet between two pixels would let some of the table through.
        return CGRect(x: outer, y: row.y, width: placed.width - 2 * outer, height: row.height)
            .onPixels(of: CGFloat(Renderer.shared.scale))
    }
    /// Asks once what is above and below the rows of a section.
    private func ask(_ s: Int) {
        func one(_ isHeader: Bool) -> Edge {
            var edge = Edge(isAsked: true)
            let given =
                isHeader
                ? delegate?.tableView(self, heightForHeaderInSection: s) ?? sectionHeaderHeight
                : delegate?.tableView(self, heightForFooterInSection: s) ?? sectionFooterHeight
            edge.view =
                isHeader
                ? delegate?.tableView(self, viewForHeaderInSection: s)
                : delegate?.tableView(self, viewForFooterInSection: s)
            edge.title =
                isHeader
                ? dataSource?.tableView(self, titleForHeaderInSection: s)
                : dataSource?.tableView(self, titleForFooterInSection: s)
            if edge.view == nil, let title = edge.title {
                let view = UITableViewHeaderFooterView(reuseIdentifier: nil)
                view.isFooter = !isHeader
                view.sides = outer + sides
                view.textLabel?.text = title
                edge.view = view
            }
            let isPlain = style == .plain
            let own: CGFloat
            if edge.title != nil, let view = edge.view as? UITableViewHeaderFooterView, given < 0 {
                let text =
                    view.textLabel?.sizeThatFits(
                        CGSize(width: placed.width - 2 * (outer + sides), height: 0)
                    ).height ?? 0
                view.textTop = isPlain ? (isHeader ? 4 : 6) : isHeader ? (s == 0 ? 28.7 : 11.7) : 7.7
                own = view.textTop + text + (isPlain ? (isHeader ? 3.7 : 6.3) : 6.3)
            } else if let view = edge.view {
                let width = placed.width - 2 * outer
                own =
                    (view as? UITableViewHeaderFooterView)?.height(width: width)
                    ?? max(0, view.fitting(width: width).height)
            } else {
                own = isPlain ? 0 : isHeader ? 17.7 : 17.3
            }
            edge.height = given >= 0 ? given : own > 0 ? (own * 3).rounded() / 3 : isPlain ? 28 : 17.7
            if edge.view == nil, isPlain, given < 0 { edge.height = 0 }
            if isHeader, isPlain, edge.height > 0 {
                edge.pad = sectionHeaderTopPadding >= 0 ? sectionHeaderTopPadding : 22
            }
            if let view = edge.view { addSubview(view) }
            return edge
        }
        let section = sections[s]
        for view in [section.header.view, section.footer.view] { view?.removeFromSuperview() }
        (section.header, section.footer) = (one(true), one(false))
    }
    /// Works out where everything is, with the heights that are known.
    private func stack() {
        var y = tableHeaderView?.frame.height ?? 0
        for section in sections {
            section.header.y = y + section.header.pad
            y = section.header.y + section.header.height
            for row in section.rows {
                row.y = y
                y += row.height
            }
            section.footer.y = y
            y += section.footer.height
            section.end = y
        }
        if let tableFooterView {
            tableFooterView.frame = CGRect(x: 0, y: y, width: placed.width, height: tableFooterView.frame.height)
            y += tableFooterView.frame.height
        } else if style != .plain {
            y += 20
        }
        contentSize = CGSize(width: placed.width, height: y)
    }
    private var lastWidth: CGFloat = 0
    /// What has cells: what is seen, and half as much above and below.
    private var filled = (low: CGFloat.infinity, high: -CGFloat.infinity)

    open override func layoutSubviews() {
        super.layoutSubviews()
        guard placed.width > 0 else { return }
        load()
        if placed.width != lastWidth {
            lastWidth = placed.width
            for section in sections {
                (section.header.isAsked, section.footer.isAsked) = (false, false)
                for row in section.rows where row.cell != nil { row.isMeasured = false }
            }
        }
        for s in sections.indices where !sections[s].header.isAsked { ask(s) }
        if let tableHeaderView {
            tableHeaderView.frame = CGRect(
                x: 0, y: 0, width: placed.width, height: tableHeaderView.frame.height)
        }
        for row in sections.flatMap(\.rows) where row.cell != nil && !row.isMeasured { measure(row) }
        stack()
        fillRows()
        place()
        tellSeen()
    }
    private func fillRows() {
        // Real heights differ from those that were guessed, so other rows may come into sight.
        for _ in 0..<20 {
            let (top, room) = (contentOffset.y, placed.height)
            filled = (top - room / 2, top + room * 1.5)
            var isNew = false
            var moved: CGFloat = 0
            for (s, section) in sections.enumerated() where section.end > filled.low {
                if section.header.y > filled.high { break }
                for (r, row) in section.rows.enumerated()
                where row.cell == nil && row.y < filled.high && row.y + row.height > filled.low {
                    let guess = row.height
                    fill(row, IndexPath(row: r, section: s))
                    if row.height != guess {
                        isNew = true
                        // What is above grows up, so that what is seen stays.
                        if row.y + guess <= top { moved += row.height - guess }
                    }
                }
            }
            guard isNew else { break }
            stack()
            if moved != 0 { contentOffset.y += moved }
        }
        for row in sections.flatMap(\.rows)
        where row.cell != nil && (row.y >= filled.high || row.y + row.height <= filled.low) { drop(row) }
    }
    private func place() {
        backgroundView?.frame = CGRect(origin: contentOffset, size: placed.size)
        let top = contentOffset.y + adjustedContentInset.top
        for section in sections {
            for (r, row) in section.rows.enumerated() {
                guard let cell = row.cell else { continue }
                cell.ends = RowBack.Ends(
                    isFirst: r == 0, isLast: r == section.rows.count - 1, isBeforeFooter: section.footer.height > 0)
                cell.frame = frame(row)
            }
            if let view = section.header.view {
                var y = section.header.y
                if style == .plain, y < top, section.end > top {
                    // It stays until the next section pushes it out.
                    y = min(top, section.end - section.header.height)
                }
                let isStuck = y != section.header.y
                let isOwn = section.header.title != nil
                view.frame = CGRect(
                    x: isOwn ? 0 : outer, y: y, width: placed.width - (isOwn ? 0 : 2 * outer),
                    height: section.header.height)
                if isOwn { view.backgroundColor = isStuck ? backgroundColor : nil }
            }
            if let view = section.footer.view {
                let isOwn = section.footer.title != nil
                view.frame = CGRect(
                    x: isOwn ? 0 : outer, y: section.footer.y, width: placed.width - (isOwn ? 0 : 2 * outer),
                    height: section.footer.height)
            }
        }
    }
    private var hasStickyHeaders: Bool { style == .plain && sections.contains { $0.header.view != nil } }
    override var laysOutOnScroll: Bool {
        let top = contentOffset.y
        return hasStickyHeaders || backgroundView != nil || top < filled.low || top + placed.height > filled.high
    }
    override func moved() {
        super.moved()
        if let open { open.close() }
        tellSeen()
    }

    // MARK: What is seen

    private var seen: Set<ObjectIdentifier> = [], lastPaths: [ObjectIdentifier: IndexPath] = [:]
    private func isSeen(_ row: Row) -> Bool {
        row.y < contentOffset.y + placed.height && row.y + row.height > contentOffset.y
    }
    private func each(_ body: (Row, UITableViewCell, IndexPath) -> Void) {
        for (s, section) in sections.enumerated() {
            for (r, row) in section.rows.enumerated() {
                if let cell = row.cell { body(row, cell, IndexPath(row: r, section: s)) }
            }
        }
    }
    private func tellSeen() {
        guard window != nil else { return }
        each { row, cell, path in
            let id = ObjectIdentifier(cell)
            lastPaths[id] = path
            if isSeen(row) {
                if seen.insert(id).inserted { delegate?.tableView(self, willDisplay: cell, forRowAt: path) }
            } else if seen.remove(id) != nil {
                delegate?.tableView(self, didEndDisplaying: cell, forRowAt: path)
            }
        }
    }
    open var visibleCells: [UITableViewCell] {
        layoutIfNeeded()
        var all: [UITableViewCell] = []
        each { row, cell, _ in if isSeen(row) { all.append(cell) } }
        return all
    }
    open var indexPathsForVisibleRows: [IndexPath]? {
        layoutIfNeeded()
        var all: [IndexPath] = []
        each { row, _, path in if isSeen(row) { all.append(path) } }
        return all
    }
    open func cellForRow(at path: IndexPath) -> UITableViewCell? { row(path)?.cell }
    open func indexPath(for cell: UITableViewCell) -> IndexPath? {
        for (s, section) in sections.enumerated() {
            if let r = section.rows.firstIndex(where: { $0.cell === cell }) { return IndexPath(row: r, section: s) }
        }
        return nil
    }
    open func indexPathForRow(at p: CGPoint) -> IndexPath? {
        indexPathsForRows(in: CGRect(origin: p, size: .zero))?.first
    }
    open func indexPathsForRows(in rect: CGRect) -> [IndexPath]? {
        layoutIfNeeded()
        var all: [IndexPath] = []
        for (s, section) in sections.enumerated() {
            for (r, row) in section.rows.enumerated() where row.y <= rect.maxY && row.y + row.height > rect.minY {
                all.append(IndexPath(row: r, section: s))
            }
        }
        return all
    }
    open func rectForRow(at path: IndexPath) -> CGRect {
        layoutIfNeeded()
        return row(path).map {
            CGRect(x: outer, y: $0.y, width: placed.width - 2 * outer, height: $0.height)
        } ?? .zero
    }
    private func section(_ s: Int) -> Section? {
        layoutIfNeeded()
        return sections.indices.contains(s) ? sections[s] : nil
    }
    open func rect(forSection s: Int) -> CGRect {
        guard let section = section(s) else { return .zero }
        let y = section.header.y - section.header.pad
        return CGRect(x: 0, y: y, width: placed.width, height: section.end - y)
    }
    open func rectForHeader(inSection s: Int) -> CGRect {
        section(s).map { CGRect(x: 0, y: $0.header.y, width: placed.width, height: $0.header.height) } ?? .zero
    }
    open func rectForFooter(inSection s: Int) -> CGRect {
        section(s).map { CGRect(x: 0, y: $0.footer.y, width: placed.width, height: $0.footer.height) } ?? .zero
    }
    open func headerView(forSection s: Int) -> UITableViewHeaderFooterView? {
        section(s)?.header.view as? UITableViewHeaderFooterView
    }
    open func footerView(forSection s: Int) -> UITableViewHeaderFooterView? {
        section(s)?.footer.view as? UITableViewHeaderFooterView
    }

    open func scrollToRow(at path: IndexPath, at position: ScrollPosition, animated: Bool) {
        layoutIfNeeded()
        // Rows on the way there were only guessed. Going there twice finds the exact place.
        for _ in 0..<2 {
            guard let row = row(path) else { return }
            let i = adjustedContentInset
            let above = i.top + sections[path.section].header.height
            let (low, high) = (row.y - above, row.y + row.height - placed.height + i.bottom)
            let now = contentOffset.y
            let to: CGFloat =
                switch position {
                case .top: low
                case .bottom: high
                case .middle: row.y + row.height / 2 - (placed.height - i.top - i.bottom) / 2 - i.top
                case .none: now > low ? low : now < high ? high : now
                }
            let last = max(-i.top, contentSize.height + i.bottom - placed.height)
            let place = CGPoint(x: 0, y: max(-i.top, min(to, last)))
            if animated { return setContentOffset(place, animated: true) }
            contentOffset = place
            setNeedsLayout()
            layoutIfNeeded()
        }
    }
    open func scrollToNearestSelectedRow(at position: ScrollPosition, animated: Bool) {
        if let path = indexPathForSelectedRow { scrollToRow(at: path, at: position, animated: animated) }
    }

    // MARK: Selection

    open var indexPathForSelectedRow: IndexPath? { indexPathsForSelectedRows?.first }
    open var indexPathsForSelectedRows: [IndexPath]? {
        var all: [IndexPath] = []
        for (s, section) in sections.enumerated() {
            for (r, row) in section.rows.enumerated() where row.isSelected { all.append(IndexPath(row: r, section: s)) }
        }
        return all.isEmpty ? nil : all
    }
    private var takesSeveral: Bool { isEditing ? allowsMultipleSelectionDuringEditing : allowsMultipleSelection }
    private func set(_ row: Row, _ on: Bool, _ isAnimated: Bool) {
        row.isSelected = on
        row.cell?.setSelected(on, animated: isAnimated)
    }
    open func selectRow(at path: IndexPath?, animated: Bool, scrollPosition: ScrollPosition) {
        if !takesSeveral || path == nil {
            for row in sections.flatMap(\.rows) where row.isSelected { set(row, false, animated) }
        }
        guard let path, let row = row(path) else { return }
        set(row, true, animated)
        if scrollPosition != .none { scrollToRow(at: path, at: scrollPosition, animated: animated) }
    }
    open func deselectRow(at path: IndexPath, animated: Bool) {
        if let row = row(path), row.isSelected { set(row, false, animated) }
    }
    func mayHighlight(_ cell: UITableViewCell) -> Bool {
        guard takesTaps, let path = indexPath(for: cell) else { return false }
        return delegate?.tableView(self, shouldHighlightRowAt: path) ?? true
    }
    private var takesTaps: Bool {
        isEditing ? allowsSelectionDuringEditing || allowsMultipleSelectionDuringEditing : allowsSelection
    }
    func tapped(_ cell: UITableViewCell) {
        if let open { return open.close() }
        guard let path = indexPath(for: cell), let row = row(path) else { return }
        if takesSeveral, row.isSelected {
            guard let path = delegate.map({ $0.tableView(self, willDeselectRowAt: path) }) ?? path else { return }
            deselectRow(at: path, animated: false)
            delegate?.tableView(self, didDeselectRowAt: path)
            return
        }
        guard let path = delegate.map({ $0.tableView(self, willSelectRowAt: path) }) ?? path, let row = self.row(path)
        else { return }
        if !takesSeveral {
            for old in indexPathsForSelectedRows ?? [] where old != path {
                deselectRow(at: old, animated: false)
                delegate?.tableView(self, didDeselectRowAt: old)
            }
        }
        set(row, true, false)
        delegate?.tableView(self, didSelectRowAt: path)
    }
    func tappedDetail(of cell: UITableViewCell) {
        if let path = indexPath(for: cell) { delegate?.tableView(self, accessoryButtonTappedForRowWith: path) }
    }

    // MARK: Editing

    private var edited = false
    open var isEditing: Bool {
        get { edited }
        set { setEditing(newValue, animated: false) }
    }
    private func editing(_ path: IndexPath) -> UITableViewCell.EditingStyle {
        guard dataSource?.tableView(self, canEditRowAt: path) ?? true else { return .none }
        return delegate?.tableView(self, editingStyleForRowAt: path) ?? .delete
    }
    open func setEditing(_ on: Bool, animated: Bool) {
        guard on != edited else { return }
        edited = on
        open?.close()
        each { _, cell, path in
            cell.editingStyle = on ? editing(path) : .none
            cell.setEditing(on, animated: animated)
        }
        setNeedsLayout()
    }
    private weak var open: UITableViewCell?
    /// Only one row at a time shows its buttons.
    func opened(_ cell: UITableViewCell?, was old: UITableViewCell) {
        if let cell {
            if open !== cell { open?.close() }
            open = cell
            if !isEditing { selectRow(at: nil, animated: true, scrollPosition: .none) }
        } else if open === old {
            open = nil
        }
    }
    func swipes(for cell: UITableViewCell) -> (leading: [UIContextualAction], trailing: [UIContextualAction]) {
        guard let path = indexPath(for: cell), dataSource?.tableView(self, canEditRowAt: path) ?? true else {
            return ([], [])
        }
        let (leading, trailing) = (
            delegate?.tableView(self, leadingSwipeActionsConfigurationForRowAt: path),
            delegate?.tableView(self, trailingSwipeActionsConfigurationForRowAt: path)
        )
        if let trailing { return (leading?.actions ?? [], trailing.actions) }
        guard editing(path) == .delete else { return (leading?.actions ?? [], []) }
        let title = delegate?.tableView(self, titleForDeleteConfirmationButtonForRowAt: path) ?? "Delete"
        let delete = UIContextualAction(style: .destructive, title: title) { [weak self, weak cell] _, _, done in
            if let cell { self?.commit(.delete, of: cell) }
            done(true)
        }
        return (leading?.actions ?? [], [delete])
    }
    func commit(_ style: UITableViewCell.EditingStyle, of cell: UITableViewCell) {
        guard let path = indexPath(for: cell) else { return }
        dataSource?.tableView(self, commit: style, forRowAt: path)
    }

    // MARK: Changes

    private var changes: ListOrder.Changes?, depth = 0
    open func beginUpdates() {
        depth += 1
        if changes == nil {
            load()
            changes = ListOrder.Changes()
        }
    }
    open func endUpdates() {
        depth -= 1
        guard depth <= 0, let all = changes else { return }
        (changes, depth) = (nil, 0)
        var order = ListOrder(sections.map(\.rows.count))
        order.apply(all)
        var stale = all.staleRows
        for s in all.staleSections where sections.indices.contains(s) {
            stale.formUnion(sections[s].rows.indices.map { IndexPath(row: $0, section: s) })
            // A section that is made anew may have any number of rows.
            if let at = order.sections.firstIndex(where: { $0.old == s }),
                let count = dataSource?.tableView(self, numberOfRowsInSection: at)
            {
                order.sections[at].rows = Array(repeating: nil, count: count)
            }
        }
        for s in order.sections.indices where order.sections[s].old == nil && order.sections[s].rows.isEmpty {
            order.sections[s].rows = Array(
                repeating: nil, count: dataSource?.tableView(self, numberOfRowsInSection: s) ?? 0)
        }
        for s in order.sections.indices {
            let count = dataSource?.tableView(self, numberOfRowsInSection: s) ?? 0
            guard order.sections[s].rows.count != count else { continue }
            // UIKit ends the app here.
            Host.warn("Section \(s) has \(count) rows, but \(order.sections[s].rows.count) follow from the updates")
            return reloadData()
        }
        rearrange(order, stale: stale, isAnimated: true)
    }
    open func performBatchUpdates(_ updates: () -> Void, completion: ((Bool) -> Void)? = nil) {
        beginUpdates()
        updates()
        endUpdates()
        completion?(true)
    }
    private func change(_ body: (inout ListOrder.Changes) -> Void) {
        beginUpdates()
        body(&changes!)
        endUpdates()
    }
    open func insertRows(at paths: [IndexPath], with animation: RowAnimation) { change { $0.newRows += paths } }
    open func deleteRows(at paths: [IndexPath], with animation: RowAnimation) { change { $0.goneRows += paths } }
    open func reloadRows(at paths: [IndexPath], with animation: RowAnimation) {
        change { $0.staleRows.formUnion(paths) }
    }
    open func reconfigureRows(at paths: [IndexPath]) { change { $0.staleRows.formUnion(paths) } }
    open func moveRow(at path: IndexPath, to new: IndexPath) { change { $0.movedRows.append((path, new)) } }
    open func insertSections(_ all: IndexSet, with animation: RowAnimation) { change { $0.newSections.formUnion(all) } }
    open func deleteSections(_ all: IndexSet, with animation: RowAnimation) {
        change { $0.goneSections.formUnion(all) }
    }
    open func reloadSections(_ all: IndexSet, with animation: RowAnimation) {
        change { $0.staleSections.formUnion(all) }
    }
    open func moveSection(_ old: Int, toSection new: Int) { reloadData() }

    /// Rows that stay keep their cells, so they move to their new places.
    func rearrange(_ order: ListOrder, stale: Set<IndexPath>, isAnimated: Bool) {
        guard isLoaded, placed.width > 0, window != nil else { return reloadData() }
        func run() {
            let old = sections
            var kept: Set<ObjectIdentifier> = []
            var new: [Section] = []
            for one in order.sections {
                let section = one.old.flatMap { old.indices.contains($0) ? old[$0] : nil } ?? Section()
                new.append(section)
                (section.header.isAsked, section.footer.isAsked) = (false, false)
            }
            let before = old.map(\.rows)
            // An update is also how apps say that heights have changed.
            for row in before.flatMap({ $0 }) where row.cell != nil { row.isMeasured = false }
            for (s, one) in order.sections.enumerated() {
                new[s].rows = one.rows.enumerated().map { r, path in
                    guard let path, before.indices.contains(path.section),
                        before[path.section].indices.contains(path.row)
                    else { return estimate(IndexPath(row: r, section: s)) }
                    let row = before[path.section][path.row]
                    if stale.contains(path) { drop(row) }
                    kept.insert(ObjectIdentifier(row))
                    return row
                }
            }
            for row in before.flatMap({ $0 }) where !kept.contains(ObjectIdentifier(row)) { drop(row) }
            for section in old where !new.contains(where: { $0 === section }) {
                for view in [section.header.view, section.footer.view] { view?.removeFromSuperview() }
            }
            sections = new
            setNeedsLayout()
            layoutIfNeeded()
        }
        if isAnimated { UIView.animate(withDuration: 0.3, animations: run) } else { run() }
    }
}

extension UITableViewCell { public enum SeparatorStyle: Int, Sendable { case none, singleLine, singleLineEtched } }

@MainActor @preconcurrency public protocol UITableViewDataSource: AnyObject {
    func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int
    func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell
    func numberOfSections(in tableView: UITableView) -> Int
    func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String?
    func tableView(_ tableView: UITableView, titleForFooterInSection section: Int) -> String?
    func tableView(_ tableView: UITableView, canEditRowAt indexPath: IndexPath) -> Bool
    func tableView(_ tableView: UITableView, canMoveRowAt indexPath: IndexPath) -> Bool
    func tableView(
        _ tableView: UITableView, commit editingStyle: UITableViewCell.EditingStyle, forRowAt indexPath: IndexPath)
    func tableView(_ tableView: UITableView, moveRowAt source: IndexPath, to destination: IndexPath)
    func sectionIndexTitles(for tableView: UITableView) -> [String]?
}
extension UITableViewDataSource {
    public func numberOfSections(in tableView: UITableView) -> Int { 1 }
    public func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String? { nil }
    public func tableView(_ tableView: UITableView, titleForFooterInSection section: Int) -> String? { nil }
    public func tableView(_ tableView: UITableView, canEditRowAt indexPath: IndexPath) -> Bool { true }
    public func tableView(_ tableView: UITableView, canMoveRowAt indexPath: IndexPath) -> Bool { false }
    public func tableView(
        _ tableView: UITableView, commit editingStyle: UITableViewCell.EditingStyle, forRowAt indexPath: IndexPath
    ) {}
    public func tableView(_ tableView: UITableView, moveRowAt source: IndexPath, to destination: IndexPath) {}
    public func sectionIndexTitles(for tableView: UITableView) -> [String]? { nil }
}
/// The preview has no use for early hints, so it never gives any.
@MainActor @preconcurrency public protocol UITableViewDataSourcePrefetching: AnyObject {
    func tableView(_ tableView: UITableView, prefetchRowsAt indexPaths: [IndexPath])
}

@MainActor @preconcurrency public protocol UITableViewDelegate: UIScrollViewDelegate {
    func tableView(_ tableView: UITableView, heightForRowAt indexPath: IndexPath) -> CGFloat
    func tableView(_ tableView: UITableView, estimatedHeightForRowAt indexPath: IndexPath) -> CGFloat
    func tableView(_ tableView: UITableView, heightForHeaderInSection section: Int) -> CGFloat
    func tableView(_ tableView: UITableView, heightForFooterInSection section: Int) -> CGFloat
    func tableView(_ tableView: UITableView, viewForHeaderInSection section: Int) -> UIView?
    func tableView(_ tableView: UITableView, viewForFooterInSection section: Int) -> UIView?
    func tableView(_ tableView: UITableView, willDisplay cell: UITableViewCell, forRowAt indexPath: IndexPath)
    func tableView(_ tableView: UITableView, didEndDisplaying cell: UITableViewCell, forRowAt indexPath: IndexPath)
    func tableView(_ tableView: UITableView, shouldHighlightRowAt indexPath: IndexPath) -> Bool
    func tableView(_ tableView: UITableView, willSelectRowAt indexPath: IndexPath) -> IndexPath?
    func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath)
    func tableView(_ tableView: UITableView, willDeselectRowAt indexPath: IndexPath) -> IndexPath?
    func tableView(_ tableView: UITableView, didDeselectRowAt indexPath: IndexPath)
    func tableView(_ tableView: UITableView, accessoryButtonTappedForRowWith indexPath: IndexPath)
    func tableView(_ tableView: UITableView, editingStyleForRowAt indexPath: IndexPath) -> UITableViewCell.EditingStyle
    func tableView(_ tableView: UITableView, titleForDeleteConfirmationButtonForRowAt indexPath: IndexPath) -> String?
    func tableView(
        _ tableView: UITableView, leadingSwipeActionsConfigurationForRowAt indexPath: IndexPath
    ) -> UISwipeActionsConfiguration?
    func tableView(
        _ tableView: UITableView, trailingSwipeActionsConfigurationForRowAt indexPath: IndexPath
    ) -> UISwipeActionsConfiguration?
}
extension UITableViewDelegate {
    public func tableView(_ t: UITableView, heightForRowAt indexPath: IndexPath) -> CGFloat { t.rowHeight }
    public func tableView(_ t: UITableView, estimatedHeightForRowAt indexPath: IndexPath) -> CGFloat {
        t.estimatedRowHeight
    }
    public func tableView(_ t: UITableView, heightForHeaderInSection section: Int) -> CGFloat { t.sectionHeaderHeight }
    public func tableView(_ t: UITableView, heightForFooterInSection section: Int) -> CGFloat { t.sectionFooterHeight }
    public func tableView(_ t: UITableView, viewForHeaderInSection section: Int) -> UIView? { nil }
    public func tableView(_ t: UITableView, viewForFooterInSection section: Int) -> UIView? { nil }
    public func tableView(_ t: UITableView, willDisplay cell: UITableViewCell, forRowAt indexPath: IndexPath) {}
    public func tableView(_ t: UITableView, didEndDisplaying cell: UITableViewCell, forRowAt indexPath: IndexPath) {}
    public func tableView(_ t: UITableView, shouldHighlightRowAt indexPath: IndexPath) -> Bool { true }
    public func tableView(_ t: UITableView, willSelectRowAt indexPath: IndexPath) -> IndexPath? { indexPath }
    public func tableView(_ t: UITableView, didSelectRowAt indexPath: IndexPath) {}
    public func tableView(_ t: UITableView, willDeselectRowAt indexPath: IndexPath) -> IndexPath? { indexPath }
    public func tableView(_ t: UITableView, didDeselectRowAt indexPath: IndexPath) {}
    public func tableView(_ t: UITableView, accessoryButtonTappedForRowWith indexPath: IndexPath) {}
    public func tableView(
        _ t: UITableView, editingStyleForRowAt indexPath: IndexPath
    ) -> UITableViewCell.EditingStyle { .delete }
    public func tableView(
        _ t: UITableView, titleForDeleteConfirmationButtonForRowAt indexPath: IndexPath
    ) -> String? { nil }
    public func tableView(
        _ t: UITableView, leadingSwipeActionsConfigurationForRowAt indexPath: IndexPath
    ) -> UISwipeActionsConfiguration? { nil }
    public func tableView(
        _ t: UITableView, trailingSwipeActionsConfigurationForRowAt indexPath: IndexPath
    ) -> UISwipeActionsConfiguration? { nil }
}
