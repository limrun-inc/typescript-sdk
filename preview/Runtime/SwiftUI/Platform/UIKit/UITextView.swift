import Components

/// Text in several styles that a person can edit, drawn by the same component as `TextEditor`. Specified in
/// Specs/Platform/UIKitText.md.
@MainActor @preconcurrency open class UITextView: UIScrollView, UITextInput {
    private let words = Words()
    private var field: TextInput { words.field }
    public let textStorage = NSTextStorage(string: ""), textContainer: NSTextContainer
    public weak var delegate: (any UITextViewDelegate)? {
        get { hears as? any UITextViewDelegate }
        set { hears = newValue }
    }

    public init(frame: CGRect, textContainer: NSTextContainer?) {
        self.textContainer = textContainer ?? NSTextContainer(size: frame.size)
        super.init(frame: frame)
        addSubview(words)
        textStorage.changed = { [weak self] in self?.changed() }
        self.textContainer.changed = { [weak self] in self?.changed() }
        field.write = { [weak self] _ in self.map { $0.written($0.placed.width) } }
        field.typed = { [weak self] in self?.typed($0) }
        field.selected = { [weak self] in self?.selectionMoved() }
        field.focused = { [weak self] on in
            guard let self else { return }
            if on { delegate?.textViewDidBeginEditing(self) } else { delegate?.textViewDidEndEditing(self) }
        }
    }
    public convenience override init(frame: CGRect) { self.init(frame: frame, textContainer: nil) }
    public required init?(coder: NSCoder) { nil }

    // MARK: Text

    open var text: String! {
        get { textStorage.string }
        set {
            replaceAll(NSAttributedString(string: newValue ?? "", attributes: looks))
        }
    }
    open var attributedText: NSAttributedString! {
        get { NSAttributedString(attributedString: textStorage) }
        set { replaceAll(newValue ?? NSAttributedString(string: "")) }
    }
    private func replaceAll(_ new: NSAttributedString) {
        typingAttributes = looks
        replace(whole, with: new)
    }
    /// The caret goes behind the new text.
    private func replace(_ range: NSRange, with new: NSAttributedString) {
        // A shorter text moves the caret already.
        let old = field.selection
        textStorage.replaceCharacters(in: range, with: new)
        select(NSRange(location: range.location + new.length, length: 0), from: old)
    }
    private var whole: NSRange { NSRange(location: 0, length: textStorage.length) }
    /// What a new text looks like: like the end of the old one.
    private var looks: [NSAttributedString.Key: Any] {
        textStorage.length == 0
            ? typingAttributes : textStorage.attributes(at: textStorage.length - 1, effectiveRange: nil)
    }
    /// What the next letter that someone types looks like.
    open var typingAttributes: [NSAttributedString.Key: Any] = [
        .font: UIFont.systemFont(ofSize: 12), .foregroundColor: UIColor.label,
    ]
    private func first(_ key: NSAttributedString.Key) -> Any? {
        textStorage.length == 0 ? typingAttributes[key] : textStorage.attribute(key, at: 0, effectiveRange: nil)
    }
    private func setAll(_ key: NSAttributedString.Key, _ value: Any?) {
        typingAttributes[key] = value
        if let value { textStorage.addAttribute(key, value: value, range: whole) }
        changed()
    }
    open var font: UIFont? {
        get { first(.font) as? UIFont }
        set { setAll(.font, newValue ?? .systemFont(ofSize: 12)) }
    }
    open var textColor: UIColor? {
        get { first(.foregroundColor) as? UIColor }
        set { setAll(.foregroundColor, newValue ?? .label) }
    }
    open var textAlignment: NSTextAlignment {
        get { (first(.paragraphStyle) as? NSParagraphStyle)?.alignment ?? .natural }
        set {
            let style = NSMutableParagraphStyle()
            if let old = first(.paragraphStyle) as? NSParagraphStyle { style.setParagraphStyle(old) }
            style.alignment = newValue
            setAll(.paragraphStyle, style)
        }
    }
    open var isEditable = true, isSelectable = true
    open var textContainerInset = UIEdgeInsets(top: 8, left: 0, bottom: 8, right: 0) { didSet { changed() } }

    open var keyboardType = UIKeyboardType.default, returnKeyType = UIReturnKeyType.default,
        textContentType: UITextContentType!, autocapitalizationType = UITextAutocapitalizationType.sentences,
        autocorrectionType = UITextAutocorrectionType.default, spellCheckingType = UITextSpellCheckingType.default,
        smartQuotesType = UITextSmartQuotesType.default, smartDashesType = UITextSmartDashesType.default,
        smartInsertDeleteType = UITextSmartInsertDeleteType.default,
        inlinePredictionType = UITextInlinePredictionType.default

    // MARK: Editing

    /// The delegate may refuse what a person typed, and may make a change of its own.
    private func typed(_ edit: TextInput.Edit) {
        guard isEditable,
            delegate?.textView(self, shouldChangeTextIn: edit.range, replacementText: edit.words) ?? true
        else {
            field.select(field.selection)
            return changed()
        }
        put(edit.words, in: edit.range)
        _invalidate()
    }
    private func put(_ words: String, in range: NSRange) {
        replace(range, with: NSAttributedString(string: words, attributes: typingAttributes))
        scrollRangeToVisible(selectedRange)
        delegate?.textViewDidChange(self)
    }
    open var hasText: Bool { textStorage.length > 0 }
    open func insertText(_ text: String) { put(text, in: selectedRange) }
    open func deleteBackward() {
        var range = selectedRange
        if range.length == 0 {
            guard range.location > 0 else { return }
            range = (textStorage.string as NSString).rangeOfComposedCharacterSequence(at: range.location - 1)
        }
        put("", in: range)
    }
    open func replace(_ range: UITextRange, withText text: String) { put(text, in: range.range) }

    open var selectedRange: NSRange {
        get { NSRange(location: field.selection.lowerBound, length: field.selection.count) }
        set { select(newValue, from: field.selection) }
    }
    private func select(_ range: NSRange, from old: Range<Int>) {
        field.select(range.location..<range.location + range.length)
        if field.selection != old { selectionMoved() }
    }
    private func selectionMoved() {
        if textStorage.length > 0 {
            let at = selectedRange.length > 0 ? selectedRange.location : max(0, selectedRange.location - 1)
            typingAttributes = textStorage.attributes(at: min(at, textStorage.length - 1), effectiveRange: nil)
        }
        delegate?.textViewDidChangeSelection(self)
    }

    // MARK: Places

    open var beginningOfDocument: UITextPosition { UITextPosition(0) }
    open var endOfDocument: UITextPosition { UITextPosition(textStorage.length) }
    open var selectedTextRange: UITextRange? {
        get { UITextRange(selectedRange) }
        set { if let newValue { selectedRange = newValue.range } }
    }
    /// The browser shows letters that are still being put together itself.
    open var markedTextRange: UITextRange? { nil }
    open func position(from position: UITextPosition, offset: Int) -> UITextPosition? {
        let new = position.offset + offset
        return (0...textStorage.length).contains(new) ? UITextPosition(new) : nil
    }
    open func offset(from: UITextPosition, to: UITextPosition) -> Int { to.offset - from.offset }
    open func textRange(from: UITextPosition, to: UITextPosition) -> UITextRange? {
        UITextRange(NSRange(location: min(from.offset, to.offset), length: abs(to.offset - from.offset)))
    }
    open func text(in range: UITextRange) -> String? {
        range.end.offset <= textStorage.length ? (textStorage.string as NSString).substring(with: range.range) : nil
    }
    private var corner: CGPoint {
        CGPoint(x: textContainerInset.left + textContainer.lineFragmentPadding, y: textContainerInset.top)
    }
    open func caretRect(for position: UITextPosition) -> CGRect {
        written(placed.width).caret(at: position.offset).offsetBy(dx: corner.x, dy: corner.y)
    }
    open func selectionRects(for range: UITextRange) -> [UITextSelectionRect] {
        let units = range.range.location..<range.range.location + range.range.length
        return written(placed.width).boxes(of: units).map {
            UITextSelectionRect($0.offsetBy(dx: corner.x, dy: corner.y))
        }
    }
    open func firstRect(for range: UITextRange) -> CGRect { selectionRects(for: range).first?.rect ?? .null }
    open func closestPosition(to point: CGPoint) -> UITextPosition? {
        let offset = written(placed.width).offset(at: CGPoint(x: point.x - corner.x, y: point.y - corner.y))
        return UITextPosition(min(offset, textStorage.length))
    }
    open func scrollRangeToVisible(_ range: NSRange) {
        guard isScrollEnabled, placed.height > 0 else { return }
        scrollRectToVisible(caretRect(for: UITextPosition(range.location + range.length)), animated: false)
    }

    // MARK: Focus

    open override var canBecomeFirstResponder: Bool { isEditable }
    open override var isFirstResponder: Bool { field.isFocused }
    @discardableResult open override func becomeFirstResponder() -> Bool {
        // The page only knows the field once it has been drawn.
        Session.shared.afterCommit.append { [field] in field.focus() }
        _invalidate()
        return true
    }
    @discardableResult open override func resignFirstResponder() -> Bool {
        if field.isFocused { field.blur() }
        return true
    }

    // MARK: Layout

    private var known: (width: CGFloat, style: UIUserInterfaceStyle, text: WrittenText)?
    private var isFitting = false
    private func changed() {
        known = nil
        field.text = textStorage.string
        invalidateIntrinsicContentSize()
        setNeedsLayout()
    }
    /// The lines in a text view of this width.
    private func written(_ width: CGFloat) -> WrittenText {
        let style = currentTraits.colorScheme == .dark ? UIUserInterfaceStyle.dark : .light
        if let known, known.width == width, known.style == style { return known.text }
        let room = max(
            0, width - textContainerInset.left - textContainerInset.right - 2 * textContainer.lineFragmentPadding)
        // The caret of an empty text is as high as a letter would be.
        let text = hasText ? textStorage : NSAttributedString(string: " ", attributes: typingAttributes)
        let new = StyledLayout(text, width: room, isRounded: false, endsWithLine: true).written(width: room)
        known = (width, style, new)
        return new
    }
    open override var isScrollEnabled: Bool {
        didSet { if isScrollEnabled != oldValue { invalidateIntrinsicContentSize() } }
    }
    open override var contentSize: CGSize {
        get {
            fit()
            return super.contentSize
        }
        set { super.contentSize = newValue }
    }
    private func fit() {
        guard !isFitting, placed.width > 0 else { return }
        isFitting = true
        defer { isFitting = false }
        let tall = written(placed.width).height + textContainerInset.top + textContainerInset.bottom
        super.contentSize = CGSize(width: placed.width, height: tall.rounded(.up))
    }
    open override func layoutSubviews() {
        super.layoutSubviews()
        // Below the text a finger puts the caret at its end.
        words.frame = CGRect(x: 0, y: 0, width: placed.width, height: max(contentSize.height, placed.height))
    }
    open override var intrinsicContentSize: CGSize {
        isScrollEnabled
            ? CGSize(width: UIView.noIntrinsicMetric, height: UIView.noIntrinsicMetric)
            : sizeThatFits(CGSize(width: placed.width > 0 ? placed.width : .infinity, height: 0))
    }
    open override func sizeThatFits(_ size: CGSize) -> CGSize {
        let text = written(size.width > 0 ? size.width : .infinity)
        func up(_ n: CGFloat) -> CGFloat { (n * 3 - 0.001).rounded(.up) / 3 }
        let across = textContainerInset.left + textContainerInset.right + 2 * textContainer.lineFragmentPadding
        return CGSize(
            width: up((text.layout.lines.map(\.width).max() ?? 0) + across),
            height: up(text.height + textContainerInset.top + textContainerInset.bottom))
    }
    override func fitting(width: CGFloat?) -> CGSize {
        isScrollEnabled
            ? super.fitting(width: width)
            : withOwnLengths(width.map { sizeThatFits(CGSize(width: $0, height: 0)) } ?? intrinsicContentSize)
    }
    override var meaning: Semantics? { nil }

    private func prepare() {
        field.label = accessibilityLabel
        field.color = UIColor.label.color.rgba(currentTraits)
        field.inset = CGSize(width: corner.x, height: corner.y)
        var input = Semantics.Input(face: (font ?? .systemFont(ofSize: 12)).face)
        input.isMultiline = true
        input.keyboard = keyboardType.inputMode
        input.returnKey = returnKeyType.enterKey
        input.content = textContentType?.s ?? "off"
        input.capitalizes = autocapitalizationType != .none
        input.corrects = autocorrectionType != .no
        field.input = input
    }

    /// The text in the scroll view.
    private final class Words: UIView {
        let field = TextInput(scrolls: false)
        override var component: Component? {
            (superview as? UITextView)?.prepare()
            return field
        }
    }
}
@MainActor @preconcurrency public protocol UITextViewDelegate: UIScrollViewDelegate {
    func textView(_ textView: UITextView, shouldChangeTextIn range: NSRange, replacementText text: String) -> Bool
    func textViewDidBeginEditing(_ textView: UITextView)
    func textViewDidEndEditing(_ textView: UITextView)
    func textViewDidChange(_ textView: UITextView)
    func textViewDidChangeSelection(_ textView: UITextView)
}
extension UITextViewDelegate {
    public func textView(
        _ textView: UITextView, shouldChangeTextIn range: NSRange, replacementText text: String
    ) -> Bool { true }
    public func textViewDidBeginEditing(_ textView: UITextView) {}
    public func textViewDidEndEditing(_ textView: UITextView) {}
    public func textViewDidChange(_ textView: UITextView) {}
    public func textViewDidChangeSelection(_ textView: UITextView) {}
}
