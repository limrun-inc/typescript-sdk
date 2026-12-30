/// Shows a text that cannot be changed by touching it.
@MainActor @preconcurrency open class UILabel: UIView {
    open var text: String? {
        get { styled?.string }
        set {
            styled = newValue.map { NSAttributedString(string: $0) }
            changed()
        }
    }
    open var attributedText: NSAttributedString? {
        get { styled }
        set {
            styled = newValue
            changed()
        }
    }
    open var font: UIFont! = .systemFont(ofSize: 17) { didSet { changed() } }
    open var textColor: UIColor! = .label { didSet { changed() } }
    open var textAlignment = NSTextAlignment.natural { didSet { changed() } }
    open var lineBreakMode = NSLineBreakMode.byTruncatingTail { didSet { changed() } }
    /// Zero is as many as fit.
    open var numberOfLines = 1 { didSet { changed() } }
    open var adjustsFontSizeToFitWidth = false, minimumScaleFactor: CGFloat = 0, preferredMaxLayoutWidth: CGFloat = 0,
        adjustsFontForContentSizeCategory = false, isEnabled = true
    private var styled: NSAttributedString?
    public override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false
    }
    public required init?(coder: NSCoder) { super.init(coder: coder) }
    private func changed() {
        invalidateIntrinsicContentSize()
        setNeedsDisplay()
    }

    /// The text with the label's own looks where it has none.
    private func full(_ mode: NSLineBreakMode) -> NSAttributedString {
        let made = NSMutableAttributedString(attributedString: styled ?? NSAttributedString(string: ""))
        let paragraph = NSMutableParagraphStyle()
        (paragraph.alignment, paragraph.lineBreakMode) = (textAlignment, mode)
        var at = 0
        while at < made.length {
            var range = NSRange()
            let old = made.attributes(at: at, effectiveRange: &range)
            for (key, value) in [.font: font!, .foregroundColor: textColor!, .paragraphStyle: paragraph]
                as [NSAttributedString.Key: Any] where old[key] == nil
            { made.addAttribute(key, value: value, range: range) }
            at = max(at + 1, range.location + range.length)
        }
        return made
    }
    private func lines(_ width: CGFloat) -> StyledLayout {
        let isOne = numberOfLines == 1
        var layout = StyledLayout(
            full(isOne ? lineBreakMode : .byWordWrapping), width: width, isRounded: false)
        if numberOfLines > 0, layout.lines.count > numberOfLines {
            layout.lines.removeLast(layout.lines.count - numberOfLines)
            layout.bottoms.removeLast(layout.bottoms.count - numberOfLines)
        }
        return layout
    }
    private func size(_ width: CGFloat) -> CGSize {
        let layout = lines(width)
        func up(_ n: CGFloat) -> CGFloat { (n * 3).rounded(.up) / 3 }
        return CGSize(width: up(layout.lines.map(\.line.width).max() ?? 0), height: up(layout.bottoms.last ?? 0))
    }
    open override var intrinsicContentSize: CGSize {
        size(
            numberOfLines == 1
                ? .infinity
                : preferredMaxLayoutWidth > 0 ? preferredMaxLayoutWidth : bounds.width > 0 ? bounds.width : .infinity)
    }
    open override func sizeThatFits(_ size: CGSize) -> CGSize { self.size(size.width > 0 ? size.width : .infinity) }
    override func fitting(width: CGFloat?) -> CGSize {
        withOwnLengths(width.map { sizeThatFits(CGSize(width: $0, height: 0)) } ?? intrinsicContentSize)
    }
    open override func draw(_ rect: CGRect) {
        guard let context = UIGraphicsGetCurrentContext() else { return }
        let layout = lines(rect.width)
        layout.draw(
            in: context, at: CGPoint(x: rect.minX, y: rect.minY + (rect.height - (layout.bottoms.last ?? 0)) / 2))
    }
    override var meaning: Semantics? {
        var s = Semantics(.text)
        s.value = text ?? ""
        s.label = accessibilityLabel
        return s
    }
}
