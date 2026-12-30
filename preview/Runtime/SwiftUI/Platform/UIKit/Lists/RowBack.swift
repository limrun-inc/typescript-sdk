/// What rows of tables and of collections have around their content: the ground, the lines to their neighbors, and the
/// buttons that show when a row is moved sideways.
@MainActor final class RowBack {
    private unowned let row: UIView
    let ground = UIView()
    private let line = UIView(), topLine = UIView()
    /// The buttons at both ends, and what hears that they show or hide.
    var actions: () -> (leading: [UIContextualAction], trailing: [UIContextualAction]) = { ([], []) }
    var opened: (Bool) -> Void = { _ in }

    init(_ row: UIView, _ content: UIView) {
        self.row = row
        for view in [ground, content, line, topLine] { row.addSubview(view) }
        for view in [ground, line, topLine] { view.isUserInteractionEnabled = false }
    }

    // MARK: Ground

    /// Which ends of a section the row is at.
    struct Ends: Equatable { var isFirst = false, isLast = false, isBeforeFooter = false }
    private var style = UITableView.Style.plain, ends = Ends()

    /// `style` is nil outside of lists.
    func place(
        style: UITableView.Style?, _ ends: Ends, isLit: Bool, color: UIColor?,
        _ configuration: UIBackgroundConfiguration?
    ) {
        (self.style, self.ends) = (style ?? .plain, ends)
        let (width, height) = (row.bounds.width, row.bounds.height)
        let whole = CGRect(x: slide, y: 0, width: width, height: height)
        let isInset = style == .insetGrouped
        let usual: UIColor? = style == .plain ? .systemBackground : .secondarySystemGroupedBackground
        if let configuration {
            configuration.dress(ground, in: whole, isLit ? .systemGray4 : color ?? usual)
        } else {
            ground.frame = whole
            ground.backgroundColor = isLit ? .systemGray4 : isSwiped ? .systemGray5 : color == nil ? usual : nil
            ground.layer.cornerRadius = slide == 0 ? 0 : min(26, height / 2)
        }
        if isInset || slide != 0 { row.clipsToBounds = true }
        row.layer.cornerCurve = .continuous
        row.layer.cornerRadius = isInset && (ends.isFirst || ends.isLast) ? min(26, height / 2) : 0
        row.layer.maskedCorners =
            ends.isFirst && ends.isLast
            ? .all
            : ends.isFirst
                ? [.layerMinXMinYCorner, .layerMaxXMinYCorner] : [.layerMinXMaxYCorner, .layerMaxXMaxYCorner]
        placeButtons(width, height)
    }
    /// `left` and `right` are the spaces beside the line below the row.
    func placeLine(isShown: Bool, from left: CGFloat, to right: CGFloat, _ color: UIColor?) {
        let (width, height) = (row.bounds.width, row.bounds.height)
        line.isHidden =
            !isShown || ends.isLast && (style == .insetGrouped || style == .plain && ends.isBeforeFooter)
        topLine.isHidden = !isShown || !ends.isFirst || style != .grouped
        for line in [line, topLine] { line.backgroundColor = color ?? UIColor(.rowSeparator) }
        topLine.frame = CGRect(x: slide, y: 0, width: width, height: 1)
        let isWhole = style == .grouped && ends.isLast
        line.frame = CGRect(
            x: slide + (isWhole ? 0 : left), y: height - 1, width: max(0, width - (isWhole ? 0 : left + right)),
            height: 1)
    }

    // MARK: Swiping

    func reset() { (slide, isSwiped) = (0, false) }
    /// How far the cell was moved to show the buttons at one of its ends.
    private(set) var slide: CGFloat = 0, isSwiped = false
    private var slideStart: CGFloat?
    private var buttons: (leading: [SwipeButton], trailing: [SwipeButton]) = ([], [])
    private func width(_ all: [SwipeButton]) -> CGFloat {
        all.isEmpty ? 0 : all.reduce(SwipeButton.gap) { $0 + $1.wide + SwipeButton.gap }
    }
    private func makeButtons() {
        guard buttons.leading.isEmpty, buttons.trailing.isEmpty else { return }
        let all = actions()
        func make(_ all: [UIContextualAction]) -> [SwipeButton] {
            all.map { action in
                let button = SwipeButton(action) { [weak self] in
                    guard let self else { return }
                    action.handler(action, row) { [weak self] _ in self?.open(false) }
                }
                row.insertSubview(button, at: 0)
                return button
            }
        }
        buttons = (make(all.leading), make(all.trailing))
    }
    private func dropButtons() {
        for view in buttons.leading + buttons.trailing { view.removeFromSuperview() }
        buttons = ([], [])
    }
    private func placeButtons(_ width: CGFloat, _ height: CGFloat) {
        let tall = max(0, min(height - 9, 43))
        var x = width - SwipeButton.gap
        for view in buttons.trailing {
            x -= view.wide
            view.frame = CGRect(x: x, y: (height - tall) / 2, width: view.wide, height: tall)
            view.isHidden = slide >= 0
            x -= SwipeButton.gap
        }
        x = SwipeButton.gap
        for view in buttons.leading {
            view.frame = CGRect(x: x, y: (height - tall) / 2, width: view.wide, height: tall)
            view.isHidden = slide <= 0
            x += view.wide + SwipeButton.gap
        }
    }
    /// Shows the buttons at the end of the row, or hides all.
    func open(_ on: Bool) {
        if on { makeButtons() }
        let to = on ? -width(buttons.trailing) : 0
        settle(at: to)
    }
    private func settle(at to: CGFloat) {
        UIView.animate(withDuration: 0.4, delay: 0, usingSpringWithDamping: 0.9, initialSpringVelocity: 0) {
            self.slide = to
            self.isSwiped = to != 0
            self.row.setNeedsLayout()
        } completion: { [weak self] _ in
            if self?.slide == 0 { self?.dropButtons() }
        }
        opened(to != 0)
    }
    var swipe: Recognizer {
        Recognizer(
            .drag(distance: 12, .horizontal),
            changed: { [weak self] drag in
                guard let self else { return }
                if slideStart == nil {
                    makeButtons()
                    opened(true)
                    slideStart = slide
                }
                let (low, high) = (-width(buttons.trailing), width(buttons.leading))
                let to = slideStart! + drag.translation.width
                slide = to < low ? low + (to - low) / 3 : to > high ? high + (to - high) / 3 : to
                isSwiped = slide != 0
                row.setNeedsLayout()
            },
            ended: { [weak self] drag in
                guard let self else { return }
                let (low, high) = (-width(buttons.trailing), width(buttons.leading))
                let rest = slide + drag.velocity.width * 0.2
                settle(at: rest < low / 2 && low < 0 ? low : rest > high / 2 && high > 0 ? high : 0)
            },
            reset: { [weak self] in self?.slideStart = nil })
    }
}

/// A gesture that needs no target.
final class Tap: UITapGestureRecognizer {
    private let action: () -> Void
    init(_ action: @escaping () -> Void) {
        self.action = action
        super.init(target: nil, action: nil)
    }
    override func report(_ new: State, at p: CGPoint) {
        super.report(new, at: p)
        action()
    }
}

/// A button behind a row.
final class SwipeButton: UIView {
    static let gap: CGFloat = 10
    let wide: CGFloat
    private let tapped: () -> Void
    init(_ action: UIContextualAction, _ tapped: @escaping () -> Void) {
        self.tapped = tapped
        let label = UILabel()
        let picture = UIImageView(image: action.image)
        label.font = .systemFont(ofSize: 13)
        label.textColor = .white
        label.text = action.title
        picture.tintColor = .white
        let text = label.intrinsicContentSize
        let image = action.image?.size ?? .zero
        let share = image.height > 0 ? min(1, 17 / image.height) : 0
        let (across, down) = (image.width * share, image.height * share)
        let gap: CGFloat = across > 0 && text.width > 0 ? 6 : 0
        wide = 24 + across + gap + text.width
        super.init(frame: CGRect(x: 0, y: 0, width: wide, height: 43))
        backgroundColor = action.backgroundColor
        layer.cornerRadius = 18
        layer.cornerCurve = .continuous
        isAccessibilityElement = true
        accessibilityLabel = action.title ?? ""
        picture.contentMode = .scaleAspectFit
        picture.frame = CGRect(x: 12, y: (43 - down) / 2, width: across, height: down)
        label.frame = CGRect(x: 12 + across + gap, y: (43 - text.height) / 2, width: text.width, height: text.height)
        for view in [picture, label] {
            view.autoresizingMask = [.flexibleTopMargin, .flexibleBottomMargin]
            addSubview(view)
        }
    }
    required init?(coder: NSCoder) { nil }
    override var meaning: Semantics? {
        var s = Semantics(.button)
        s.label = accessibilityLabel
        return s
    }
    override var recognizers: [Recognizer] { [.tap { [weak self] in self?.tapped() }] }
}

@MainActor @preconcurrency open class UIContextualAction: NSObject {
    public enum Style: Int, Sendable { case normal, destructive }
    public typealias Handler = (UIContextualAction, UIView, @escaping (Bool) -> Void) -> Void
    public let style: Style, handler: Handler
    open var title: String?, image: UIImage?
    open var backgroundColor: UIColor!
    public init(style: Style, title: String?, handler: @escaping Handler) {
        (self.style, self.title, self.handler) = (style, title, handler)
        backgroundColor = style == .destructive ? .systemRed : .systemGray3
        super.init()
    }
}
@MainActor @preconcurrency open class UISwipeActionsConfiguration: NSObject {
    public let actions: [UIContextualAction]
    open var performsFirstActionWithFullSwipe = true
    public init(actions: [UIContextualAction]) {
        self.actions = actions
        super.init()
    }
}
