/// A view of a collection that is used again for another place once it is out of sight.
@MainActor @preconcurrency open class UICollectionReusableView: UIView {
    open internal(set) var reuseIdentifier: String?
    /// Nil for cells.
    var kind: String?
    public override init(frame: CGRect) { super.init(frame: frame) }
    public required init?(coder: NSCoder) { nil }
    open func prepareForReuse() {}
    open func apply(_ attributes: UICollectionViewLayoutAttributes) {}
    /// Says how large the view likes to be, where the layout leaves that open.
    open func preferredLayoutAttributesFitting(
        _ attributes: UICollectionViewLayoutAttributes
    ) -> UICollectionViewLayoutAttributes { attributes }

    /// The size for a place whose width, height or both are up to the view.
    final func size(for place: UICollectionViewLayoutAttributes, _ open: (width: Bool, height: Bool)) -> CGSize {
        let new = place.copy() as! UICollectionViewLayoutAttributes
        let own = inside(width: open.width ? nil : place.size.width)
        func up(_ x: CGFloat) -> CGFloat { (x * 3 - 0.01).rounded(.up) / 3 }
        if open.width, own.width > 0 { new.size.width = up(own.width) }
        if open.height, own.height > 0 { new.size.height = up(own.height) }
        return preferredLayoutAttributesFitting(new).size
    }
    func inside(width: CGFloat?) -> CGSize {
        systemLayoutSizeFitting(
            CGSize(width: width ?? 0, height: 0),
            withHorizontalFittingPriority: width == nil ? .fittingSizeLevel : .required,
            verticalFittingPriority: .fittingSizeLevel)
    }
}

@MainActor @preconcurrency open class UICollectionViewCell: UICollectionReusableView {
    public let contentView = UIView()
    weak var collection: UICollectionView?

    public override init(frame: CGRect) {
        super.init(frame: frame)
        contentView.insetsLayoutMarginsFromSafeArea = false
        contentView.frame = bounds
        addContent()
    }
    public required init?(coder: NSCoder) { nil }
    func addContent() { addSubview(contentView) }

    // MARK: Content

    private(set) var filled: (UIView & UIContentView)?
    open var contentConfiguration: (any UIContentConfiguration)? {
        didSet {
            if let new = contentConfiguration?.updated(for: configurationState) {
                if let filled, filled.supports(new) {
                    filled.configuration = new
                } else {
                    filled?.removeFromSuperview()
                    let view = new.makeContentView()
                    filled = view
                    contentView.addSubview(view)
                }
            } else {
                filled?.removeFromSuperview()
                filled = nil
            }
            insideChanged()
        }
    }
    open var backgroundConfiguration: UIBackgroundConfiguration? { didSet { setNeedsLayout() } }
    open func defaultBackgroundConfiguration() -> UIBackgroundConfiguration { .listCell() }
    open var automaticallyUpdatesContentConfiguration = true, automaticallyUpdatesBackgroundConfiguration = true
    open var configurationState: UICellConfigurationState {
        var state = UICellConfigurationState(traitCollection: traitCollection)
        (state.isSelected, state.isHighlighted) = (isSelected, isHighlighted)
        return state
    }
    public typealias ConfigurationUpdateHandler = (UICollectionViewCell, UICellConfigurationState) -> Void
    open var configurationUpdateHandler: ConfigurationUpdateHandler? { didSet { setNeedsUpdateConfiguration() } }
    private var needsUpdate = true
    open func setNeedsUpdateConfiguration() {
        needsUpdate = true
        setNeedsLayout()
    }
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
        if let new { insertSubview(new, belowSubview: contentView) }
        setNeedsLayout()
    }
    private lazy var ground: UIView = {
        let view = UIView()
        view.isUserInteractionEnabled = false
        insertSubview(view, at: 0)
        return view
    }()

    // MARK: State

    open var isSelected = false { didSet { if isSelected != oldValue { setNeedsUpdateConfiguration() } } }
    open var isHighlighted = false { didSet { if isHighlighted != oldValue { setNeedsUpdateConfiguration() } } }
    open override func prepareForReuse() {
        super.prepareForReuse()
        (isHighlighted, isSelected) = (false, false)
    }

    // MARK: Layout

    override func inside(width: CGFloat?) -> CGSize {
        filled?.fitting(width: width) ?? LayoutSolver.size(of: contentView, width: width)
    }
    open override func layoutSubviews() {
        super.layoutSubviews()
        updateIfNeeded()
        contentView.frame = bounds
        filled?.frame = contentView.bounds
        for view in [backgroundView, selectedBackgroundView] { view?.frame = bounds }
        selectedBackgroundView?.isHidden = !(isSelected || isHighlighted)
        if let backgroundConfiguration { backgroundConfiguration.dress(ground, in: bounds, nil) }
    }
    func updateIfNeeded() {
        guard needsUpdate else { return }
        needsUpdate = false
        updateConfiguration(using: configurationState)
    }

    // MARK: Touches

    /// Whether the collection allowed the touch that is going on. It is only asked once.
    private var mayPress: Bool?
    override var recognizers: [Recognizer] {
        guard isUserInteractionEnabled, collection != nil else { return super.recognizers }
        return super.recognizers + [
            .tap { [weak self] in
                guard let self else { return }
                let may = mayPress ?? collection?.pressed(self, true)
                release()
                mayPress = nil
                if may == true { collection?.tapped(self) }
            }
        ]
    }
    override var press: ((Bool) -> Void)? {
        { [weak self] on in
            guard let self, collection != nil else { return }
            if on { mayPress = collection?.pressed(self, true) } else { release() }
        }
    }
    private func release() {
        if isHighlighted { _ = collection?.pressed(self, false) }
    }
}

/// A row of a list in a collection, with things beside its content.
@MainActor @preconcurrency open class UICollectionViewListCell: UICollectionViewCell {
    private var back: RowBack!
    override func addContent() {
        back = RowBack(self, contentView)
        back.actions = { [weak self] in self.map { $0.collection?.swipes(for: $0) ?? ([], []) } ?? ([], []) }
        back.opened = { [weak self] on in self.map { $0.collection?.opened(on ? $0 : nil, was: $0) } }
    }
    /// The list that the cell is in, and what it is there.
    private var list: UICollectionLayoutListConfiguration?
    func join(_ collection: UICollectionView, _ list: UICollectionLayoutListConfiguration?, _ kind: String?) {
        (self.list, self.kind) = (list, kind)
        if collection.isEditing != isEditing { isEditing = collection.isEditing }
    }
    var ends = RowBack.Ends() { didSet { if ends != oldValue { setNeedsLayout() } } }
    private var sides: CGFloat { list?.appearance == .insetGrouped ? 20 : 16 }
    private var least: CGFloat { kind != nil ? 0 : list?.isSidebar == true ? 44 : 52 }

    open func defaultContentConfiguration() -> UIListContentConfiguration {
        guard let kind else { return list?.isSidebar == true ? .sidebarCell() : Self.listCell }
        let isFooter = kind == UICollectionView.elementKindSectionFooter
        var new = isFooter ? UIListContentConfiguration.groupedFooter() : .groupedHeader()
        new.margins = nil
        (new.above, new.below) = isFooter ? (8, 6) : (10, 10)
        return new
    }
    private static var listCell: UIListContentConfiguration {
        var new = UIListContentConfiguration.cell()
        (new.above, new.below) = (15, 15)
        return new
    }
    open var accessories: [UICellAccessory] = [] { didSet { setAccessories() } }
    open var indentationLevel = 0 { didSet { setNeedsLayout() } }
    open var indentationWidth: CGFloat = 10, indentsAccessories = true
    open var isEditing = false { didSet { if isEditing != oldValue { setAccessories() } } }
    open override var configurationState: UICellConfigurationState {
        var state = super.configurationState
        state.isEditing = isEditing
        return state
    }
    open override func prepareForReuse() {
        super.prepareForReuse()
        back.reset()
    }
    func close() { back.open(false) }

    // MARK: Accessories

    private var beside: [(view: UIView, accessory: UICellAccessory)] = []
    private func setAccessories() {
        for one in beside { one.view.removeFromSuperview() }
        beside = accessories.filter { $0.isShown(isEditing) }.map { accessory in
            let view = accessory.make(self)
            addSubview(view)
            return (view, accessory)
        }
        insideChanged()
    }
    /// Something at the start of a row takes the place of its indentation.
    private var indent: CGFloat {
        beside.contains(where: \.accessory.isLeading) ? 0 : CGFloat(indentationLevel) * indentationWidth
    }
    /// The room that an accessory takes.
    private func width(_ one: (view: UIView, accessory: UICellAccessory)) -> CGFloat {
        one.accessory.width ?? max(one.view.frame.width, one.accessory.isPicture ? 24 : 0)
    }
    private func ends(_ width: CGFloat) -> (start: CGFloat, end: CGFloat) {
        let gap: CGFloat = 8
        var (start, end) = (indent, width)
        let leading = beside.filter(\.accessory.isLeading)
        let trailing = beside.filter { !$0.accessory.isLeading }
        if !leading.isEmpty {
            start += sides + leading.reduce(0) { $0 + self.width($1) } + gap * CGFloat(leading.count - 1)
        }
        if !trailing.isEmpty {
            end -= sides + trailing.reduce(0) { $0 + self.width($1) } + gap * CGFloat(trailing.count - 1)
        }
        return (start, end)
    }
    /// Content that made way for something at its start is closer to it.
    private var innerSides: CGFloat { beside.contains(where: \.accessory.isLeading) ? 16 : sides }
    private func tellContent() {
        if let view = filled as? UIListContentView { (view.sides, view.least) = (innerSides, least) }
        (filled as? HostedContentView)?.sides = innerSides
    }
    override func inside(width: CGFloat?) -> CGSize {
        tellContent()
        let whole = width ?? .greatestFiniteMagnitude
        let (start, end) = ends(whole)
        var size = super.inside(width: width.map { _ in max(0, end - start) })
        size.width += width == nil ? 0 : whole - (end - start)
        size.height = max(size.height, least)
        return size
    }

    // MARK: Layout

    open override func layoutSubviews() {
        super.layoutSubviews()
        tellContent()
        let (width, height, slide) = (bounds.width, bounds.height, back.slide)
        let isRow = kind == nil && list != nil
        let isLit = (isSelected || isHighlighted) && !back.isSwiped
        back.place(
            style: list?.style, ends, isLit: isLit && selectedBackgroundView == nil && isRow,
            color: isRow && list?.isSidebar != true ? backgroundColor : backgroundColor ?? .clear,
            backgroundConfiguration)
        if !isRow { back.ground.backgroundColor = backgroundConfiguration?.backgroundColor }
        let (start, end) = ends(width)
        contentView.frame = CGRect(x: slide + start, y: 0, width: max(0, end - start), height: height)
        filled?.frame = contentView.bounds
        func put(_ one: (view: UIView, accessory: UICellAccessory), _ middle: CGFloat) {
            let size = one.view.frame.size
            one.view.frame = CGRect(
                x: slide + middle - size.width / 2, y: (height - size.height) / 2, width: size.width,
                height: size.height)
        }
        var x = sides
        for one in beside where one.accessory.isLeading {
            put(one, x + self.width(one) / 2)
            x += self.width(one) + 8
        }
        x = width - sides
        for one in beside.reversed() where !one.accessory.isLeading {
            put(one, x - self.width(one) / 2)
            x -= self.width(one) + 8
        }
        let text = (filled as? UIListContentView)?.textStart ?? (filled is HostedContentView ? innerSides : sides)
        back.placeLine(
            isShown: isRow && !isLit && list?.showsSeparators == true && list?.appearance != .sidebar,
            from: start + text, to: sides, list?.separatorConfiguration.color)
    }
    override var recognizers: [Recognizer] {
        guard isUserInteractionEnabled, collection != nil, kind == nil, list != nil else { return super.recognizers }
        return super.recognizers + [back.swipe]
    }
}

/// Something beside the content of a row.
@MainActor @preconcurrency public struct UICellAccessory {
    public enum DisplayedState: Hashable, Sendable { case always, whenEditing, whenNotEditing }
    public enum Placement {
        case leading(displayed: DisplayedState = .always, at: ([UICellAccessory]) -> Int = { $0.count })
        case trailing(displayed: DisplayedState = .always, at: ([UICellAccessory]) -> Int = { _ in 0 })
    }
    public enum LayoutDimension { case actual, standard, custom(CGFloat) }
    var displayed: DisplayedState, isLeading = false, isPicture = true, width: CGFloat?, isHidden = false
    var make: @MainActor (UICollectionViewListCell) -> UIView
    func isShown(_ isEditing: Bool) -> Bool {
        !isHidden && (displayed == .always || (displayed == .whenEditing) == isEditing)
    }

    private static func symbol(
        _ name: String, _ size: CGSize, _ color: UIColor?, _ action: (@MainActor () -> Void)? = nil
    ) -> UIView {
        let view = UIImageView(image: UIImage(systemName: name))
        view.contentMode = .scaleAspectFit
        view.frame.size = size
        if let color { view.tintColor = color }
        if let action {
            view.isUserInteractionEnabled = true
            view.addGestureRecognizer(Tap(action))
        }
        return view
    }
    private init(
        _ displayed: DisplayedState, isHidden: Bool = false, width: CGFloat? = nil, isLeading: Bool = false,
        isPicture: Bool = true, _ make: @escaping @MainActor (UICollectionViewListCell) -> UIView
    ) {
        (self.displayed, self.isHidden, self.width) = (displayed, isHidden, width)
        (self.isLeading, self.isPicture, self.make) = (isLeading, isPicture, make)
    }

    /// What most accessories can be told.
    public struct Options {
        public var isHidden: Bool, reservedLayoutWidth: LayoutDimension?, tintColor: UIColor?
        public init(isHidden: Bool? = nil, reservedLayoutWidth: LayoutDimension? = nil, tintColor: UIColor? = nil) {
            (self.isHidden, self.reservedLayoutWidth, self.tintColor) = (
                isHidden ?? false, reservedLayoutWidth, tintColor
            )
        }
        var width: CGFloat? { if case .custom(let x) = reservedLayoutWidth { x } else { nil } }
    }
    public typealias DisclosureIndicatorOptions = Options
    public typealias CheckmarkOptions = Options
    public typealias DeleteOptions = Options
    public typealias InsertOptions = Options
    public typealias DetailOptions = Options

    public static func disclosureIndicator(
        displayed: DisplayedState = .always, options: DisclosureIndicatorOptions = Options()
    ) -> Self {
        Self(displayed, isHidden: options.isHidden, width: options.width ?? 14) { _ in
            symbol("chevron.right", CGSize(width: 10.3, height: 14), options.tintColor ?? .tertiaryLabel)
        }
    }
    public static func checkmark(displayed: DisplayedState = .always, options: CheckmarkOptions = Options()) -> Self {
        Self(displayed, isHidden: options.isHidden, width: options.width) { _ in
            symbol("checkmark", CGSize(width: 19, height: 17.3), options.tintColor)
        }
    }
    public static func detail(
        displayed: DisplayedState = .always, options: DetailOptions = Options(), actionHandler: (() -> Void)? = nil
    ) -> Self {
        Self(displayed, isHidden: options.isHidden, width: options.width ?? 24) { _ in
            symbol("info.circle", CGSize(width: 25.7, height: 25.7), options.tintColor) { actionHandler?() }
        }
    }
    public static func delete(
        displayed: DisplayedState = .whenEditing, options: DeleteOptions = Options(), actionHandler: (() -> Void)? = nil
    ) -> Self {
        Self(displayed, isHidden: options.isHidden, width: options.width, isLeading: true) { cell in
            symbol("minus.circle.fill", CGSize(width: 22, height: 22), options.tintColor ?? .systemRed) { [weak cell] in
                if let actionHandler { actionHandler() } else { cell?.showSwipes() }
            }
        }
    }
    public static func insert(
        displayed: DisplayedState = .whenEditing, options: InsertOptions = Options(), actionHandler: (() -> Void)? = nil
    ) -> Self {
        Self(displayed, isHidden: options.isHidden, width: options.width, isLeading: true) { _ in
            symbol("plus.circle.fill", CGSize(width: 22, height: 22), options.tintColor ?? .systemGreen) {
                actionHandler?()
            }
        }
    }

    public struct LabelOptions {
        public var isHidden: Bool, tintColor: UIColor, font: UIFont
        public init(
            isHidden: Bool? = nil, reservedLayoutWidth: LayoutDimension? = nil, tintColor: UIColor? = nil,
            font: UIFont? = nil, adjustsFontForContentSizeCategory: Bool? = nil
        ) {
            self.isHidden = isHidden ?? false
            (self.tintColor, self.font) = (tintColor ?? .secondaryLabel, font ?? .preferredFont(forTextStyle: .body))
        }
    }
    public static func label(
        text: String, displayed: DisplayedState = .always, options: LabelOptions = LabelOptions()
    ) -> Self {
        Self(displayed, isHidden: options.isHidden, isPicture: false) { _ in
            let label = UILabel()
            (label.text, label.font, label.textColor) = (text, options.font, options.tintColor)
            label.frame.size = label.intrinsicContentSize
            return label
        }
    }

    public struct CustomViewConfiguration {
        public let customView: UIView, placement: Placement
        public var isHidden: Bool, reservedLayoutWidth: LayoutDimension?, tintColor: UIColor?
        public var maintainsFixedSize: Bool
        public init(
            customView: UIView, placement: Placement, isHidden: Bool? = nil,
            reservedLayoutWidth: LayoutDimension? = nil,
            tintColor: UIColor? = nil, maintainsFixedSize: Bool? = nil
        ) {
            (self.customView, self.placement, self.isHidden) = (customView, placement, isHidden ?? false)
            (self.reservedLayoutWidth, self.tintColor) = (reservedLayoutWidth, tintColor)
            self.maintainsFixedSize = maintainsFixedSize ?? false
        }
    }
    public static func customView(configuration c: CustomViewConfiguration) -> Self {
        let (displayed, isLeading): (DisplayedState, Bool) =
            switch c.placement {
            case .leading(let displayed, _): (displayed, true)
            case .trailing(let displayed, _): (displayed, false)
            }
        var width: CGFloat?
        if case .custom(let x) = c.reservedLayoutWidth { width = x }
        return Self(
            displayed, isHidden: c.isHidden, width: width, isLeading: isLeading, isPicture: c.customView is UIImageView
        ) { _ in
            let own = c.customView.fitting(width: nil)
            if !c.maintainsFixedSize, own.width > 0, own.height > 0 { c.customView.frame.size = own }
            if let color = c.tintColor { c.customView.tintColor = color }
            return c.customView
        }
    }
}
extension UICollectionViewListCell { fileprivate func showSwipes() { back.open(true) } }
