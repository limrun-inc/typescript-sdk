/// What a cell shows, apart from the cell itself.
@MainActor @preconcurrency public protocol UIContentConfiguration {
    func makeContentView() -> any UIView & UIContentView
    func updated(for state: any UIConfigurationState) -> Self
}
extension UIContentConfiguration { public func updated(for state: any UIConfigurationState) -> Self { self } }
@MainActor @preconcurrency public protocol UIContentView: AnyObject {
    var configuration: any UIContentConfiguration { get set }
    func supports(_ configuration: any UIContentConfiguration) -> Bool
}
extension UIContentView {
    public func supports(_ new: any UIContentConfiguration) -> Bool { type(of: new) == type(of: configuration) }
}

public protocol UIConfigurationState {
    var traitCollection: UITraitCollection { get set }
}
public struct UIViewConfigurationState: UIConfigurationState, Hashable {
    public static func == (a: Self, b: Self) -> Bool {
        (a.isSelected, a.isHighlighted, a.isDisabled) == (b.isSelected, b.isHighlighted, b.isDisabled)
    }
    public func hash(into h: inout Hasher) { h.combine([isSelected, isHighlighted, isDisabled]) }
    public var traitCollection: UITraitCollection
    public var isSelected = false, isHighlighted = false, isDisabled = false, isFocused = false, isPinned = false
    public init(traitCollection: UITraitCollection) { self.traitCollection = traitCollection }
}
public struct UICellConfigurationState: UIConfigurationState {
    public var traitCollection: UITraitCollection
    public var isSelected = false, isHighlighted = false, isDisabled = false, isFocused = false, isPinned = false,
        isEditing = false, isSwiped = false, isExpanded = false, isReordering = false
    public init(traitCollection: UITraitCollection) { self.traitCollection = traitCollection }
}

/// Behind the content of a cell.
public struct UIBackgroundConfiguration: Hashable, Sendable {
    public var backgroundColor: UIColor?
    public var cornerRadius: CGFloat = 0, backgroundInsets = NSDirectionalEdgeInsets.zero
    public var strokeColor: UIColor?, strokeWidth: CGFloat = 0
    public static func clear() -> Self { Self(backgroundColor: .clear) }
    public static func listPlainCell() -> Self { Self() }
    public static func listGroupedCell() -> Self { Self() }
    public static func listCell() -> Self { Self() }
    public static func listSidebarCell() -> Self { Self(backgroundColor: .clear) }
    public static func listPlainHeaderFooter() -> Self { Self() }
    public static func listGroupedHeaderFooter() -> Self { Self() }
    public func updated(for state: any UIConfigurationState) -> Self { self }
    @MainActor func dress(_ view: UIView, in area: CGRect, _ usual: UIColor?) {
        let i = backgroundInsets
        view.frame = area.inset(by: UIEdgeInsets(top: i.top, left: i.leading, bottom: i.bottom, right: i.trailing))
        view.backgroundColor = backgroundColor ?? usual
        view.layer.cornerRadius = cornerRadius
        view.layer.borderColor = strokeColor?.cgColor
        view.layer.borderWidth = strokeColor == nil ? 0 : strokeWidth
    }
}

/// A text, a second one and an image, as in most lists. Specs/Platform/UIKitTables.md has the sizes.
public struct UIListContentConfiguration: UIContentConfiguration, Hashable {
    public struct TextProperties: Hashable {
        public enum TextAlignment: Hashable, Sendable { case natural, center, justified }
        public enum TextTransform: Hashable, Sendable { case none, uppercase, lowercase, capitalized }
        public var font: UIFont, color: UIColor, numberOfLines = 0, alignment = TextAlignment.natural,
            lineBreakMode = NSLineBreakMode.byTruncatingTail, adjustsFontSizeToFitWidth = false,
            minimumScaleFactor: CGFloat = 0, adjustsFontForContentSizeCategory = true, transform = TextTransform.none
        public func resolvedColor() -> UIColor { color }
        func shown(_ text: String?) -> String? {
            switch transform {
            case .none: text
            case .uppercase: text?.uppercased()
            case .lowercase: text?.lowercased()
            case .capitalized: text?.capitalized
            }
        }
    }
    public struct ImageProperties: Hashable {
        public var tintColor: UIColor?, cornerRadius: CGFloat = 0, maximumSize = CGSize.zero,
            reservedLayoutSize = CGSize.zero, preferredSymbolConfiguration: UIImage.SymbolConfiguration?
        public static let standardDimension: CGFloat = -1
        public static func == (a: Self, b: Self) -> Bool {
            a.tintColor == b.tintColor && a.cornerRadius == b.cornerRadius && a.maximumSize == b.maximumSize
                && a.reservedLayoutSize == b.reservedLayoutSize
        }
        public func hash(into h: inout Hasher) { h.combine(tintColor) }
    }
    public var image: UIImage?, text: String?, secondaryText: String?
    public var attributedText: NSAttributedString?, secondaryAttributedText: NSAttributedString?
    public var imageProperties = ImageProperties(),
        textProperties = TextProperties(font: .preferredFont(forTextStyle: .body), color: .label),
        secondaryTextProperties = TextProperties(
            font: .preferredFont(forTextStyle: .subheadline), color: .secondaryLabel)
    public var axesPreservingSuperviewLayoutMargins: Int = 0
    public var prefersSideBySideTextAndSecondaryText = false
    public var imageToTextPadding: CGFloat = 16, textToSecondaryTextHorizontalPadding: CGFloat = 8,
        textToSecondaryTextVerticalPadding: CGFloat = 4
    /// Nil leaves it to the list.
    var margins: NSDirectionalEdgeInsets?
    public var directionalLayoutMargins: NSDirectionalEdgeInsets {
        get { margins ?? NSDirectionalEdgeInsets(top: 15.5, leading: 16, bottom: 15.5, trailing: 16) }
        set { margins = newValue }
    }
    /// How high a cell is at least.
    var least: CGFloat = 53
    /// The space above and below if nothing else says.
    var above: CGFloat = 15.5, below: CGFloat = 15.5

    public static func cell() -> Self { Self() }
    public static func subtitleCell() -> Self {
        var new = Self()
        (new.above, new.below, new.textToSecondaryTextVerticalPadding) = (15, 15, 0)
        return new
    }
    public static func valueCell() -> Self {
        var new = Self()
        new.prefersSideBySideTextAndSecondaryText = true
        new.secondaryTextProperties.font = .preferredFont(forTextStyle: .body)
        return new
    }
    public static func sidebarCell() -> Self {
        var new = Self()
        (new.above, new.below, new.least) = (4, 4, 44)
        return new
    }
    public static func sidebarSubtitleCell() -> Self {
        var new = sidebarCell()
        new.textToSecondaryTextVerticalPadding = 0
        new.secondaryTextProperties.font = .preferredFont(forTextStyle: .footnote)
        return new
    }
    public static func accompaniedSidebarCell() -> Self { Self() }
    public static func accompaniedSidebarSubtitleCell() -> Self { Self() }
    public static func header() -> Self { groupedHeader() }
    public static func footer() -> Self { groupedFooter() }
    public static func plainHeader() -> Self { edge(.systemFont(ofSize: 17, weight: .semibold)) }
    public static func groupedHeader() -> Self { plainHeader() }
    public static func prominentInsetGroupedHeader() -> Self {
        var new = edge(.systemFont(ofSize: 20, weight: .semibold))
        new.textProperties.color = .label
        return new
    }
    public static func extraProminentInsetGroupedHeader() -> Self { prominentInsetGroupedHeader() }
    public static func sidebarHeader() -> Self { plainHeader() }
    public static func plainFooter() -> Self { edge(.preferredFont(forTextStyle: .footnote)) }
    public static func groupedFooter() -> Self { plainFooter() }
    private static func edge(_ font: UIFont) -> Self {
        var new = Self()
        (new.textProperties.font, new.textProperties.color, new.least) = (font, .secondaryLabel, 0)
        new.margins = NSDirectionalEdgeInsets(top: 7, leading: 16, bottom: 7, trailing: 16)
        return new
    }
    public func makeContentView() -> any UIView & UIContentView { UIListContentView(configuration: self) }
}

@MainActor @preconcurrency open class UIListContentView: UIView, UIContentView {
    private let picture = UIImageView(), first = UILabel(), second = UILabel()
    /// What the list has at the sides if the configuration does not say.
    var sides: CGFloat = 16 { didSet { if sides != oldValue { setNeedsLayout() } } }
    /// How high the list wants its rows at least.
    var least: CGFloat?
    private var shown: UIListContentConfiguration
    open var configuration: any UIContentConfiguration {
        get { shown }
        set {
            guard let new = newValue as? UIListContentConfiguration else { return }
            shown = new
            fill()
        }
    }
    public init(configuration: UIListContentConfiguration) {
        shown = configuration
        super.init(frame: .zero)
        for view in [picture, first, second] { addSubview(view) }
        fill()
    }
    public required init?(coder: NSCoder) { nil }

    private func fill() {
        picture.image = shown.image
        picture.tintColor = shown.imageProperties.tintColor
        picture.contentMode = .scaleAspectFit
        picture.layer.cornerRadius = shown.imageProperties.cornerRadius
        picture.clipsToBounds = shown.imageProperties.cornerRadius > 0
        func set(
            _ label: UILabel, _ text: String?, _ styled: NSAttributedString?,
            _ p: UIListContentConfiguration.TextProperties
        ) {
            label.font = p.font
            label.textColor = p.color
            label.numberOfLines = p.numberOfLines
            label.textAlignment = p.alignment == .center ? .center : p.alignment == .justified ? .justified : .natural
            if let styled { label.attributedText = styled } else { label.text = p.shown(text) }
            label.isHidden = styled == nil && text == nil
        }
        set(first, shown.text, shown.attributedText, shown.textProperties)
        set(second, shown.secondaryText, shown.secondaryAttributedText, shown.secondaryTextProperties)
        setNeedsLayout()
        insideChanged()
    }
    private var pictureSize: CGSize {
        guard let image = shown.image else { return .zero }
        // Symbols are as large as text of 22 points.
        let isSymbol = if case .symbol = image.src { true } else { false }
        var size =
            isSymbol ? CGSize(width: image.size.width * 22 / 17, height: image.size.height * 22 / 17) : image.size
        let most = shown.imageProperties.maximumSize
        let share = min(
            1, most.width > 0 ? most.width / max(1, size.width) : 1,
            most.height > 0 ? most.height / max(1, size.height) : 1)
        size = CGSize(width: size.width * share, height: size.height * share)
        return size
    }
    /// The space for the image, which symbols of all widths share so that texts line up.
    private var pictureRoom: CGFloat {
        guard let image = shown.image else { return 0 }
        let reserved = shown.imageProperties.reservedLayoutSize.width
        if reserved > 0 { return reserved }
        if case .symbol = image.src { return 24 }
        return pictureSize.width
    }
    private var insets: NSDirectionalEdgeInsets {
        shown.margins ?? NSDirectionalEdgeInsets(top: shown.above, leading: sides, bottom: shown.below, trailing: sides)
    }
    /// Where the texts start, and so the line under a cell.
    var textStart: CGFloat { insets.leading + (shown.image == nil ? 0 : pictureRoom + shown.imageToTextPadding) }

    private func texts(_ width: CGFloat) -> (first: CGRect, second: CGRect, height: CGFloat) {
        let room = max(0, width - textStart - insets.trailing)
        func size(_ label: UILabel, _ width: CGFloat) -> CGSize {
            label.isHidden ? .zero : label.sizeThatFits(CGSize(width: max(1, width), height: 0))
        }
        let (a, b) = (size(first, room), size(second, room))
        let isBeside =
            shown.prefersSideBySideTextAndSecondaryText && !second.isHidden
            && a.width + shown.textToSecondaryTextHorizontalPadding + b.width <= room
        if isBeside {
            let height = max(a.height, b.height)
            return (
                CGRect(x: textStart, y: (height - a.height) / 2, width: a.width, height: a.height),
                CGRect(x: textStart + room - b.width, y: (height - b.height) / 2, width: b.width, height: b.height),
                height
            )
        }
        let gap = first.isHidden || second.isHidden ? 0 : shown.textToSecondaryTextVerticalPadding
        // Centered text needs the whole width.
        let wide = shown.textProperties.alignment == .natural ? a.width : room
        return (
            CGRect(x: textStart, y: 0, width: wide, height: a.height),
            CGRect(x: textStart, y: a.height + gap, width: b.width, height: b.height), a.height + gap + b.height
        )
    }
    override func fitting(width: CGFloat?) -> CGSize {
        let all = texts(width ?? .greatestFiniteMagnitude)
        // Symbols are part of the text, so they do not make a row higher.
        let isSymbol = if case .symbol = shown.image?.src { true } else { false }
        let height = max(all.height, isSymbol ? 0 : pictureSize.height) + insets.top + insets.bottom
        return CGSize(
            width: width ?? max(all.first.maxX, all.second.maxX) + insets.trailing,
            height: max(least ?? shown.least, (height * 3).rounded(.up) / 3))
    }
    open override var intrinsicContentSize: CGSize { fitting(width: nil) }
    open override func sizeThatFits(_ size: CGSize) -> CGSize { fitting(width: size.width) }
    open override func layoutSubviews() {
        super.layoutSubviews()
        let all = texts(bounds.width)
        let top = insets.top + max(0, bounds.height - insets.top - insets.bottom - all.height) / 2
        first.frame = all.first.offsetBy(dx: 0, dy: top)
        second.frame = all.second.offsetBy(dx: 0, dy: top)
        let size = pictureSize
        picture.frame = CGRect(
            x: insets.leading + (pictureRoom - size.width) / 2, y: (bounds.height - size.height) / 2, width: size.width,
            height: size.height)
    }
}
