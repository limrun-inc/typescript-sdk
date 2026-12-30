/// One row of a table. Specs/Platform/UIKitTables.md has the measurements.
@MainActor @preconcurrency open class UITableViewCell: _StyledView {
    public override init(style: CellStyle, reuseIdentifier: String?) {
        (self.style, self.reuseIdentifier) = (style, reuseIdentifier)
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        frame.size = CGSize(width: 320, height: 52)
        contentView.layoutMargins = UIEdgeInsets(top: 15, left: 16, bottom: 15, right: 16)
        contentView.insetsLayoutMarginsFromSafeArea = false
        back = RowBack(self, contentView)
        back.actions = { [weak self] in self.map { $0.table?.swipes(for: $0) ?? ([], []) } ?? ([], []) }
        back.opened = { [weak self] on in self.map { $0.table?.opened(on ? $0 : nil, was: $0) } }
    }
    public required init?(coder: NSCoder) { nil }
    public convenience init() { self.init(style: .default, reuseIdentifier: nil) }
    public convenience init(frame: CGRect) { self.init(style: .default, reuseIdentifier: nil) }

    public enum CellStyle: Int, Sendable { case `default`, value1, value2, subtitle }
    public enum SelectionStyle: Int, Sendable { case none, blue, gray, `default` }
    public enum AccessoryType: Int, Sendable {
        case none, disclosureIndicator, detailDisclosureButton, checkmark, detailButton
    }
    public enum EditingStyle: Int, Sendable { case none, delete, insert }

    private let style: CellStyle
    public let reuseIdentifier: String?
    public let contentView = UIView()
    private var back: RowBack!

    // MARK: Content

    private var made: [String: UIView] = [:]
    private func part<T: UIView>(_ name: String, _ make: () -> T) -> T {
        if let view = made[name] as? T { return view }
        let view = make()
        made[name] = view
        contentView.addSubview(view)
        return view
    }
    open var textLabel: UILabel? {
        part("text") {
            let label = UILabel()
            label.font = .systemFont(ofSize: style == .value2 ? 13 : 17)
            if style == .value2 { (label.textColor, label.textAlignment) = (.tintColor, .right) }
            return label
        }
    }
    open var detailTextLabel: UILabel? {
        guard style != .default else { return nil }
        return part("detail") {
            let label = UILabel()
            label.font = .systemFont(ofSize: style == .value1 ? 17 : style == .value2 ? 13 : 15)
            label.textColor = style == .value2 ? .label : .secondaryLabel
            return label
        }
    }
    open var imageView: UIImageView? { style == .value2 ? nil : part("image") { UIImageView() } }

    private var filled: (UIView & UIContentView)?
    open var contentConfiguration: (any UIContentConfiguration)? {
        didSet {
            guard let new = contentConfiguration else {
                filled?.removeFromSuperview()
                return filled = nil
            }
            for view in made.values { view.removeFromSuperview() }
            made = [:]
            if let filled, filled.supports(new) {
                filled.configuration = new.updated(for: configurationState)
            } else {
                filled?.removeFromSuperview()
                let view = new.updated(for: configurationState).makeContentView()
                filled = view
                contentView.addSubview(view)
            }
            insideChanged()
        }
    }
    open func defaultContentConfiguration() -> UIListContentConfiguration {
        style == .value1 ? .valueCell() : style == .subtitle ? .subtitleCell() : .cell()
    }
    open var backgroundConfiguration: UIBackgroundConfiguration? { didSet { setNeedsLayout() } }
    open func defaultBackgroundConfiguration() -> UIBackgroundConfiguration { .listPlainCell() }
    open var automaticallyUpdatesContentConfiguration = true, automaticallyUpdatesBackgroundConfiguration = true
    open var configurationState: UICellConfigurationState {
        var state = UICellConfigurationState(traitCollection: traitCollection)
        (state.isSelected, state.isHighlighted, state.isEditing) = (isSelected, isHighlighted, isEditing)
        return state
    }
    public typealias ConfigurationUpdateHandler = (UITableViewCell, UICellConfigurationState) -> Void
    open var configurationUpdateHandler: ConfigurationUpdateHandler? { didSet { setNeedsUpdateConfiguration() } }
    open func setNeedsUpdateConfiguration() {
        needsUpdate = true
        setNeedsLayout()
    }
    private var needsUpdate = true
    open func updateConfiguration(using state: UICellConfigurationState) {
        configurationUpdateHandler?(self, state)
        if automaticallyUpdatesContentConfiguration, let filled, let now = contentConfiguration {
            filled.configuration = now.updated(for: state)
        }
    }
    open var backgroundView: UIView? { didSet { swap(oldValue, backgroundView) } }
    open var selectedBackgroundView: UIView? { didSet { swap(oldValue, selectedBackgroundView) } }
    private func swap(_ old: UIView?, _ new: UIView?) {
        old?.removeFromSuperview()
        // Touches there are for the cell.
        new?.isUserInteractionEnabled = false
        if let new { insertSubview(new, aboveSubview: back.ground) }
        setNeedsLayout()
    }
    open func prepareForReuse() {
        back.reset()
        setHighlighted(false, animated: false)
    }

    // MARK: State

    open var selectionStyle = SelectionStyle.default { didSet { setNeedsLayout() } }
    open var isSelected: Bool {
        get { chosen }
        set { setSelected(newValue, animated: false) }
    }
    open var isHighlighted: Bool {
        get { lit }
        set { setHighlighted(newValue, animated: false) }
    }
    open var isEditing: Bool {
        get { edited }
        set { setEditing(newValue, animated: false) }
    }
    private var chosen = false, lit = false, edited = false
    open func setSelected(_ selected: Bool, animated: Bool) { change(animated) { self.chosen = selected } }
    open func setHighlighted(_ highlighted: Bool, animated: Bool) { change(animated) { self.lit = highlighted } }
    open func setEditing(_ editing: Bool, animated: Bool) { change(animated) { self.edited = editing } }
    private func change(_ isAnimated: Bool, _ body: @escaping () -> Void) {
        let before = (chosen, lit, edited)
        func run() {
            body()
            if before != (chosen, lit, edited) { setNeedsUpdateConfiguration() }
        }
        if isAnimated, window != nil { UIView.animate(withDuration: 0.3, animations: run) } else { run() }
    }
    open internal(set) var editingStyle = EditingStyle.none
    open var shouldIndentWhileEditing = true, showsReorderControl = false
    open private(set) var showingDeleteConfirmation = false
    open var focusStyle = 0, userInteractionEnabledWhileDragging = false

    // MARK: Accessories

    open var accessoryType = AccessoryType.none { didSet { if accessoryType != oldValue { setAccessory() } } }
    open var editingAccessoryType = AccessoryType.none
    open var accessoryView: UIView? {
        didSet {
            oldValue?.removeFromSuperview()
            if let accessoryView { addSubview(accessoryView) }
            setAccessory()
        }
    }
    open var editingAccessoryView: UIView?
    private var marks: [UIView] = []
    private func setAccessory() {
        for view in marks { view.removeFromSuperview() }
        marks = []
        func mark(_ name: String, _ size: CGSize, _ color: UIColor?) -> UIImageView {
            let view = UIImageView(image: UIImage(systemName: name))
            view.frame.size = size
            view.contentMode = .scaleAspectFit
            if let color { view.tintColor = color }
            marks.append(view)
            addSubview(view)
            return view
        }
        guard accessoryView == nil else { return setNeedsLayout() }
        if accessoryType == .detailButton || accessoryType == .detailDisclosureButton {
            let info = mark("info.circle", CGSize(width: 25.7, height: 25.7), nil)
            info.isUserInteractionEnabled = true
            info.addGestureRecognizer(Tap { [weak self] in self.map { $0.table?.tappedDetail(of: $0) } })
        }
        if accessoryType == .disclosureIndicator || accessoryType == .detailDisclosureButton {
            _ = mark("chevron.right", CGSize(width: 10.3, height: 14), .tertiaryLabel)
        }
        if accessoryType == .checkmark { _ = mark("checkmark", CGSize(width: 19, height: 17.3), nil) }
        setNeedsLayout()
    }
    /// Hides the buttons beside the row.
    func close() { back.open(false) }
    /// How far the content reaches.
    private func contentEnd(_ width: CGFloat) -> CGFloat {
        if isEditing { return width }
        if let accessoryView { return width - 20 - accessoryView.frame.width }
        switch accessoryType {
        case .none: return width
        case .disclosureIndicator: return width - 30.3
        case .checkmark: return width - 44
        case .detailButton, .detailDisclosureButton: return width - (accessoryType == .detailButton ? 44 : 62.3)
        }
    }
    private var contentStart: CGFloat { isEditing && editingStyle != .none && shouldIndentWhileEditing ? 44 : 0 }

    // MARK: Layout

    weak var table: UITableView?
    /// The space at both sides of the content, and which ends of a section the cell is at.
    var sides: CGFloat = 16
    var ends = RowBack.Ends() { didSet { if ends != oldValue { setNeedsLayout() } } }
    private var ownInset: UIEdgeInsets?
    open var separatorInset: UIEdgeInsets {
        get { ownInset ?? table?.ownSeparatorInset ?? UIEdgeInsets(top: 0, left: sides, bottom: 0, right: 0) }
        set {
            ownInset = newValue
            setNeedsLayout()
        }
    }
    open var indentationLevel = 0 { didSet { setNeedsLayout() } }
    open var indentationWidth: CGFloat = 10
    /// Where the text begins in the content, when nothing says otherwise.
    private var textStart: CGFloat {
        let own = (ownInset ?? table?.ownSeparatorInset).map { max(16, $0.left) } ?? 20
        let start = own + CGFloat(indentationLevel) * indentationWidth
        guard let image = (made["image"] as? UIImageView)?.image else { return start }
        // Symbols share a middle, so that texts under each other line up.
        if case .symbol = image.src { return sides + 39 }
        return sides + image.size.width + 16
    }

    /// The height that shows all of the content.
    func height(width: CGFloat) -> CGFloat {
        let room = contentEnd(width) - contentStart
        if let filled {
            passSides(filled)
            let least: CGFloat = filled is HostedContentView ? 52 : 0
            return max(least, filled.fitting(width: room).height)
        }
        if made.isEmpty {
            contentView.layoutMargins = UIEdgeInsets(top: 15, left: sides, bottom: 15, right: sides)
            let own = LayoutSolver.size(of: contentView, width: room).height
            if own > 0 { return (own * 3).rounded(.up) / 3 }
            return 52
        }
        let text = CGSize(width: room - textStart - (contentEnd(width) < width ? 8 : sides), height: 0)
        let (a, b) = (made["text"]?.sizeThatFits(text).height ?? 0, made["detail"]?.sizeThatFits(text).height ?? 0)
        return max(52, style == .subtitle && b > 0 ? max(62, a + b + 23.7) : max(a, b) + 23.7)
    }
    private func passSides(_ view: UIView) {
        (view as? UIListContentView)?.sides = sides
        (view as? HostedContentView)?.sides = sides
    }

    open override func layoutSubviews() {
        super.layoutSubviews()
        if needsUpdate {
            needsUpdate = false
            updateConfiguration(using: configurationState)
        }
        let (width, height) = (bounds.width, bounds.height)
        let whole = CGRect(x: back.slide, y: 0, width: width, height: height)
        let isLit = (isSelected || isHighlighted) && !back.isSwiped && selectionStyle != .none
        back.place(
            style: table?.style, ends, isLit: isLit && selectedBackgroundView == nil, color: backgroundColor,
            backgroundConfiguration)
        for view in [backgroundView, selectedBackgroundView] { view?.frame = whole }
        selectedBackgroundView?.isHidden = !isLit

        let (start, end) = (contentStart, contentEnd(width))
        contentView.frame = CGRect(x: back.slide + start, y: 0, width: max(0, end - start), height: height)
        filled?.frame = contentView.bounds
        if let filled { passSides(filled) }
        placeParts(isNarrower: end < width)
        placeAccessories(width, height)
        placeLine(isLit)
    }
    private func placeParts(isNarrower: Bool) {
        guard !made.isEmpty else { return }
        let room = contentView.bounds
        // Content that made way for the buttons of editing starts closer.
        let x = contentStart > 0 && made["image"] == nil ? 16 : textStart
        let right = room.width - (isNarrower ? 8 : table?.style == .insetGrouped ? 20 : 16)
        if let view = made["image"] as? UIImageView {
            let size = view.image?.size ?? .zero
            var left = sides
            if case .symbol = view.image?.src { left += 12 - size.width / 2 }
            view.frame = CGRect(x: left, y: (room.height - size.height) / 2, width: size.width, height: size.height)
        }
        let (text, detail) = (made["text"], made["detail"])
        let wide = CGSize(width: right - x, height: 0)
        let (a, b) = (text?.sizeThatFits(wide) ?? .zero, detail?.sizeThatFits(wide) ?? .zero)
        func middle(_ size: CGSize) -> CGFloat { (room.height - size.height) / 2 }
        switch style {
        case .default: text?.frame = CGRect(x: x, y: 0, width: right - x, height: room.height)
        case .subtitle:
            let top = b.height > 0 ? (room.height - a.height - b.height - 3) / 2 : middle(a)
            text?.frame = CGRect(x: x, y: top - (b.height > 0 ? 1.2 : 0), width: a.width, height: a.height)
            detail?.frame = CGRect(x: x, y: top + a.height + 1.8, width: b.width, height: b.height)
        case .value1:
            detail?.frame = CGRect(x: right - b.width, y: middle(b), width: b.width, height: b.height)
            text?.frame = CGRect(x: x, y: middle(a), width: min(a.width, right - b.width - x), height: a.height)
        case .value2:
            text?.frame = CGRect(x: x, y: middle(a), width: 91, height: a.height)
            detail?.frame = CGRect(x: x + 97, y: middle(b), width: min(b.width, right - x - 97), height: b.height)
        }
    }
    private func placeAccessories(_ width: CGFloat, _ height: CGFloat) {
        func put(_ view: UIView, end: CGFloat) {
            let size = view.frame.size
            view.frame = CGRect(
                x: back.slide + end - size.width, y: (height - size.height) / 2, width: size.width, height: size.height)
            view.isHidden = isEditing
        }
        if let accessoryView { put(accessoryView, end: width - 20) }
        var end = width - (accessoryType == .checkmark ? 22.5 : accessoryType == .detailButton ? 16.6 : 20)
        for view in marks.reversed() {
            put(view, end: end)
            end -= view.frame.width + 9
        }
        if isEditing, editingStyle != .none {
            let button = editButton ?? makeEditButton()
            button.isHidden = false
            button.frame = CGRect(x: 21 + back.slide, y: (height - 22) / 2, width: 22, height: 22)
        } else {
            editButton?.isHidden = true
        }
    }
    private var editButton: UIView?
    private func makeEditButton() -> UIView {
        let isInsert = editingStyle == .insert
        let view = UIImageView(image: UIImage(systemName: isInsert ? "plus.circle.fill" : "minus.circle.fill"))
        view.tintColor = isInsert ? .systemGreen : .systemRed
        view.contentMode = .scaleAspectFit
        view.isUserInteractionEnabled = true
        view.accessibilityLabel = isInsert ? "Insert" : "Remove"
        view.addGestureRecognizer(
            Tap { [weak self] in
                guard let self else { return }
                if isInsert { table?.commit(.insert, of: self) } else { back.open(true) }
            })
        addSubview(view)
        editButton = view
        return view
    }
    private func placeLine(_ isLit: Bool) {
        var (left, right) = (20.0 as CGFloat, table?.style == .insetGrouped ? 20.0 : 16.0)
        if let own = ownInset ?? table?.ownSeparatorInset {
            (left, right) = (own.left, own.right)
        } else if let list = filled as? UIListContentView {
            left = max(20, contentStart + list.textStart)
        } else if filled != nil {
            left = max(20, contentStart + sides)
        } else if made["image"] != nil {
            left = textStart
        }
        let isShown = table != nil && table?.separatorStyle != UITableViewCell.SeparatorStyle.none && !isLit
        back.placeLine(isShown: isShown, from: left, to: right, table?.separatorColor)
    }

    // MARK: Touches

    override var recognizers: [Recognizer] {
        guard isUserInteractionEnabled, let table else { return super.recognizers }
        let tap = Recognizer.tap { [weak self] in
            guard let self else { return }
            defer { mayPress = nil }
            if back.slide != 0 { back.open(false) } else if mayPress ?? table.mayHighlight(self) { table.tapped(self) }
        }
        return super.recognizers + [tap, back.swipe]
    }
    /// Whether the table allowed the touch that is going on. It is only asked once.
    private var mayPress: Bool?
    override var press: ((Bool) -> Void)? {
        { [weak self] on in
            guard let self, back.slide == 0 else { return }
            if on { mayPress = table?.mayHighlight(self) }
            if mayPress == true { setHighlighted(on, animated: false) }
        }
    }

}

/// What stands above or below the rows of a section.
@MainActor @preconcurrency open class UITableViewHeaderFooterView: _ReusableView {
    public override init(reuseIdentifier: String?) {
        self.reuseIdentifier = reuseIdentifier
        super.init(reuseIdentifier: reuseIdentifier)
        contentView.insetsLayoutMarginsFromSafeArea = false
        addSubview(contentView)
    }
    public required init?(coder: NSCoder) { nil }
    public convenience init(frame: CGRect) { self.init(reuseIdentifier: nil) }

    public let reuseIdentifier: String?
    public let contentView = UIView()
    var isFooter = false, sides: CGFloat = 16
    private var label: UILabel?
    open var textLabel: UILabel? {
        if label == nil, filled == nil {
            let new = UILabel()
            new.font = isFooter ? .systemFont(ofSize: 13) : .systemFont(ofSize: 17, weight: .semibold)
            new.textColor = .secondaryLabel
            new.numberOfLines = 0
            contentView.addSubview(new)
            label = new
        }
        return label
    }
    open var detailTextLabel: UILabel? { nil }
    open var backgroundView: UIView? {
        didSet {
            oldValue?.removeFromSuperview()
            if let backgroundView { insertSubview(backgroundView, at: 0) }
            setNeedsLayout()
        }
    }
    open var backgroundConfiguration: UIBackgroundConfiguration? {
        didSet { backgroundColor = backgroundConfiguration?.backgroundColor }
    }
    private var filled: (UIView & UIContentView)?
    open var contentConfiguration: (any UIContentConfiguration)? {
        didSet {
            label?.removeFromSuperview()
            label = nil
            filled?.removeFromSuperview()
            filled = contentConfiguration?.makeContentView()
            if let filled { contentView.addSubview(filled) }
            insideChanged()
        }
    }
    open func defaultContentConfiguration() -> UIListContentConfiguration { isFooter ? .plainFooter() : .plainHeader() }
    open func prepareForReuse() {}

    /// How high it is for its content, or nil if nothing says.
    func height(width: CGFloat) -> CGFloat? {
        if let filled { return filled.fitting(width: width).height }
        let own = LayoutSolver.size(of: contentView, width: width).height
        return own > 0 ? own : nil
    }
    /// Where the text is, from the top.
    var textTop: CGFloat = 4
    open override func layoutSubviews() {
        super.layoutSubviews()
        contentView.frame = bounds
        backgroundView?.frame = bounds
        filled?.frame = bounds
        if let label {
            let size = label.sizeThatFits(CGSize(width: bounds.width - 2 * sides, height: 0))
            label.frame = CGRect(x: sides, y: textTop, width: size.width, height: size.height)
        }
    }
}
