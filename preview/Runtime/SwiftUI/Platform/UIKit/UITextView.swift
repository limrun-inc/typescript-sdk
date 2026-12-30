import Components

/// Text that a person can edit, drawn by the same component as `TextEditor`. It has one font and one color.
@MainActor @preconcurrency open class UITextView: UIScrollView {
    private let field = TextInput()
    public weak var delegate: (any UITextViewDelegate)? {
        get { hears as? any UITextViewDelegate }
        set { hears = newValue }
    }
    open var text: String! = "" {
        didSet {
            field.text = text ?? ""
            invalidateIntrinsicContentSize()
        }
    }
    open var font: UIFont? = .systemFont(ofSize: 12) { didSet { invalidateIntrinsicContentSize() } }
    open var textColor: UIColor? = .label { didSet { _viewChanged() } }
    open var textAlignment = NSTextAlignment.natural { didSet { _viewChanged() } }
    open var isEditable = true, isSelectable = true
    open var textContainerInset = UIEdgeInsets(top: 8, left: 0, bottom: 8, right: 0) {
        didSet { invalidateIntrinsicContentSize() }
    }
    open var selectedRange: NSRange {
        get { NSRange(location: field.selection.lowerBound, length: field.selection.count) }
        set {
            field.select(newValue.location..<newValue.location + newValue.length)
            delegate?.textViewDidChangeSelection(self)
        }
    }
    public override init(frame: CGRect) {
        super.init(frame: frame)
        field.input.isMultiline = true
        field.changed = { [weak self] in self?.typed($0) }
        field.selected = { [weak self] in self.map { $0.delegate?.textViewDidChangeSelection($0) } }
        field.focused = { [weak self] on in
            guard let self else { return }
            if on { delegate?.textViewDidBeginEditing(self) } else { delegate?.textViewDidEndEditing(self) }
        }
    }
    public required init?(coder: NSCoder) { nil }
    private func typed(_ new: String) {
        guard isEditable else {
            field.text = text ?? ""
            return _invalidate()
        }
        text = new
        delegate?.textViewDidChange(self)
        _invalidate()
    }
    open func insertText(_ words: String) {
        let whole = text ?? ""
        guard let range = Range(selectedRange, in: whole) else { return }
        let end = selectedRange.location + words.utf16.count
        text = whole.replacingCharacters(in: range, with: words)
        field.select(end..<end)
        delegate?.textViewDidChange(self)
    }
    open func scrollRangeToVisible(_ range: NSRange) {}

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

    private func prepare() {
        guard let font else { return }
        field.input.face = font.face
        field.input.alignment = textAlignment == .center ? 0.5 : textAlignment == .right ? 1 : 0
        field.lineHeight = font.lineHeight
        field.color = (textColor ?? .label).color.rgba(currentTraits)
        field.inset = CGSize(width: textContainerInset.left, height: textContainerInset.top)
    }
    open override func sizeThatFits(_ size: CGSize) -> CGSize {
        prepare()
        return field.sizeThatFits(width: size.width, height: nil)
    }
    override var component: Component? {
        prepare()
        return field
    }
}
@MainActor @preconcurrency public protocol UITextViewDelegate: UIScrollViewDelegate {
    func textViewDidBeginEditing(_ textView: UITextView)
    func textViewDidEndEditing(_ textView: UITextView)
    func textViewDidChange(_ textView: UITextView)
    func textViewDidChangeSelection(_ textView: UITextView)
}
extension UITextViewDelegate {
    public func textViewDidBeginEditing(_ textView: UITextView) {}
    public func textViewDidEndEditing(_ textView: UITextView) {}
    public func textViewDidChange(_ textView: UITextView) {}
    public func textViewDidChangeSelection(_ textView: UITextView) {}
}
