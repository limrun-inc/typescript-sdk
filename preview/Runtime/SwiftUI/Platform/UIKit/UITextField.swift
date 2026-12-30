import Components

/// One line of text that a person can edit, drawn by the same component as `TextField`.
@MainActor @preconcurrency open class UITextField: UIControl {
    public enum BorderStyle: Int, Sendable { case none, line, bezel, roundedRect }
    public enum ViewMode: Int, Sendable { case never, whileEditing, unlessEditing, always }

    private let words = Words(), back = UIView(frame: .zero)
    private var field: TextInput { words.field }
    private lazy var clear: UIButton = {
        let button = UIButton(type: .custom)
        button.setImage(UIImage(systemName: "xmark.circle.fill"), for: .normal)
        button.tintColor = .tertiaryLabel
        button.addAction(UIAction { [weak self] _ in self?.clearText() }, for: .touchUpInside)
        return button
    }()

    open weak var delegate: (any UITextFieldDelegate)?
    open var text: String? {
        get { field.text }
        set {
            field.text = newValue ?? ""
            changed()
        }
    }
    open var attributedText: NSAttributedString? {
        get { NSAttributedString(string: field.text) }
        set { text = newValue?.string }
    }
    open var placeholder: String? { didSet { changed() } }
    open var attributedPlaceholder: NSAttributedString? { didSet { placeholder = attributedPlaceholder?.string } }
    open var font: UIFont? = .systemFont(ofSize: 17) { didSet { changed() } }
    open var textColor: UIColor? = .label { didSet { changed() } }
    open var textAlignment = NSTextAlignment.natural { didSet { changed() } }
    open var borderStyle = BorderStyle.none { didSet { changed() } }
    open var clearButtonMode = ViewMode.never { didSet { changed() } }
    open var leftViewMode = ViewMode.never { didSet { changed() } }
    open var rightViewMode = ViewMode.never { didSet { changed() } }
    open var leftView: UIView? { didSet { replace(oldValue, with: leftView) } }
    open var rightView: UIView? { didSet { replace(oldValue, with: rightView) } }
    open var isSecureTextEntry = false { didSet { changed() } }
    open var keyboardType = UIKeyboardType.default { didSet { changed() } }
    open var returnKeyType = UIReturnKeyType.default { didSet { changed() } }
    open var textContentType: UITextContentType! { didSet { changed() } }
    open var autocapitalizationType = UITextAutocapitalizationType.sentences { didSet { changed() } }
    open var autocorrectionType = UITextAutocorrectionType.default { didSet { changed() } }
    open var clearsOnBeginEditing = false, adjustsFontSizeToFitWidth = false, minimumFontSize: CGFloat = 0
    open var isEditing: Bool { field.isFocused }

    public override init(frame: CGRect) {
        super.init(frame: frame)
        back.isUserInteractionEnabled = false
        addSubview(back)
        addSubview(words)
        field.typed = { [weak self] in self?.typed($0) }
        field.focused = { [weak self] in self?.focused($0) }
        field.submitted = { [weak self] in
            guard let self, delegate?.textFieldShouldReturn(self) ?? true else { return }
            sendActions(for: .editingDidEndOnExit)
        }
    }
    public required init?(coder: NSCoder) { nil }

    // MARK: Editing

    /// A delegate may refuse the change and write a text of its own.
    private func typed(_ edit: TextInput.Edit) {
        guard delegate?.textField(self, shouldChangeCharactersIn: edit.range, replacementString: edit.words) ?? true
        else { return changed() }
        field.text = edit.text
        changed()
        sendActions(for: .editingChanged)
        delegate?.textFieldDidChangeSelection(self)
        _invalidate()
    }
    private func focused(_ on: Bool) {
        if on {
            if clearsOnBeginEditing { text = "" }
            sendActions(for: .editingDidBegin)
            delegate?.textFieldDidBeginEditing(self)
        } else {
            sendActions(for: .editingDidEnd)
            delegate?.textFieldDidEndEditing(self)
        }
        changed()
    }
    private func clearText() {
        guard delegate?.textFieldShouldClear(self) ?? true else { return }
        text = ""
        sendActions(for: .editingChanged)
    }
    open override var canBecomeFirstResponder: Bool { isEnabled }
    open override var isFirstResponder: Bool { field.isFocused }
    @discardableResult open override func becomeFirstResponder() -> Bool {
        guard isEnabled, delegate?.textFieldShouldBeginEditing(self) ?? true else { return false }
        // The page only knows the field once it has been drawn.
        Session.shared.afterCommit.append { [field] in field.focus(atEnd: true) }
        _invalidate()
        return true
    }
    @discardableResult open override func resignFirstResponder() -> Bool {
        if field.isFocused { field.blur() }
        return true
    }

    // MARK: Layout

    private func replace(_ old: UIView?, with new: UIView?) {
        old?.removeFromSuperview()
        if let new { addSubview(new) }
        changed()
    }
    private func shows(_ mode: ViewMode) -> Bool {
        switch mode {
        case .never: false
        case .always: true
        case .whileEditing: isEditing
        case .unlessEditing: !isEditing
        }
    }
    private var showsClear: Bool { shows(clearButtonMode) && !field.text.isEmpty }
    private func changed() {
        invalidateIntrinsicContentSize()
        setNeedsLayout()
        _viewChanged()
    }
    override func stateChanged() {
        super.stateChanged()
        _viewChanged()
    }
    /// The room that the border takes on each side.
    private var border: CGSize {
        switch borderStyle {
        case .none: .zero
        case .line: CGSize(width: 2, height: 2)
        case .bezel: CGSize(width: 7, height: 4)
        case .roundedRect: CGSize(width: 7, height: 2)
        }
    }
    open override var intrinsicContentSize: CGSize {
        let font = font ?? .systemFont(ofSize: 17)
        let longest =
            [field.text, placeholder ?? ""].map {
                NSAttributedString(string: $0, attributes: [.font: font]).size().width
            }.max() ?? 0
        let sides = [(leftView, leftViewMode), (rightView, rightViewMode)].reduce(0) {
            $0 + (shows($1.1) ? $1.0?.frame.width ?? 0 : 0)
        }
        let height = (font.lineHeight + 1).rounded(.up)
        let bordered =
            switch borderStyle {
            case .none: height
            case .line: height + 8
            case .bezel: height + 10
            case .roundedRect: max(34, height + 8)
            }
        return CGSize(width: longest + 2 * border.width + sides, height: bordered)
    }
    open override func sizeThatFits(_ size: CGSize) -> CGSize { intrinsicContentSize }
    open func borderRect(forBounds bounds: CGRect) -> CGRect { bounds }
    open func leftViewRect(forBounds bounds: CGRect) -> CGRect {
        let size = shows(leftViewMode) ? leftView?.frame.size ?? .zero : .zero
        return CGRect(x: bounds.minX, y: bounds.midY - size.height / 2, width: size.width, height: size.height)
    }
    open func rightViewRect(forBounds bounds: CGRect) -> CGRect {
        let size = shows(rightViewMode) ? rightView?.frame.size ?? .zero : .zero
        return CGRect(
            x: bounds.maxX - size.width, y: bounds.midY - size.height / 2, width: size.width, height: size.height)
    }
    open func clearButtonRect(forBounds bounds: CGRect) -> CGRect {
        CGRect(x: bounds.maxX - 24, y: bounds.midY - 9.5, width: 19, height: 19)
    }
    open func textRect(forBounds bounds: CGRect) -> CGRect {
        let left = leftViewRect(forBounds: bounds).width
        let right = rightViewRect(forBounds: bounds).width
        let start = max(border.width, left)
        let end = max(border.width, showsClear ? 27 : right)
        return CGRect(
            x: bounds.minX + start, y: bounds.minY + border.height, width: max(0, bounds.width - start - end),
            height: max(0, bounds.height - 2 * border.height))
    }
    open func editingRect(forBounds bounds: CGRect) -> CGRect { textRect(forBounds: bounds) }
    open func placeholderRect(forBounds bounds: CGRect) -> CGRect { textRect(forBounds: bounds) }

    open override func layoutSubviews() {
        super.layoutSubviews()
        back.frame = borderRect(forBounds: bounds)
        back.isHidden = borderStyle == .none
        back.backgroundColor = borderStyle == .roundedRect ? .systemBackground : nil
        back.layer.cornerRadius = borderStyle == .roundedRect ? 5 : 0
        back.layer.borderWidth = borderStyle == .roundedRect ? 0.5 : 1
        back.layer.borderColor = (borderStyle == .roundedRect ? UIColor.separator : .label).cgColor
        words.frame = isEditing ? editingRect(forBounds: bounds) : textRect(forBounds: bounds)
        if let leftView {
            (leftView.frame, leftView.isHidden) = (leftViewRect(forBounds: bounds), !shows(leftViewMode))
        }
        if let rightView {
            (rightView.frame, rightView.isHidden) = (rightViewRect(forBounds: bounds), !shows(rightViewMode))
        }
        if showsClear, clear.superview == nil { addSubview(clear) }
        clear.isHidden = !showsClear
        clear.frame = clearButtonRect(forBounds: bounds)
        prepare()
    }
    private func prepare() {
        let font = font ?? .systemFont(ofSize: 17)
        // One line as tall as the field puts the text in the middle of it.
        field.lineHeight = max(font.lineHeight, words.bounds.height)
        field.color = (textColor ?? .label).color.rgba(currentTraits)
        field.appearance = appearance
        field.label = placeholder ?? ""
        var input = Semantics.Input(face: font.face)
        input.isSecure = isSecureTextEntry
        input.alignment = textAlignment == .center ? 0.5 : textAlignment == .right ? 1 : 0
        input.keyboard = keyboardType.inputMode
        input.returnKey = returnKeyType.enterKey
        input.content = textContentType?.s ?? "off"
        input.capitalizes = autocapitalizationType != .none
        input.corrects = autocorrectionType != .no
        field.input = input
        field.prompt = { [placeholder, face = font.face, lineHeight = field.lineHeight, appearance] in
            let layout = TextLayout(
                [TextRun(placeholder ?? "", face)], width: $0, lines: 1, lineHeight: lineHeight,
                textHeight: face.lineHeight, ascent: face.ascent)
            return TextInput.Prompt(
                TextContents(layout, fill: .color(appearance.pick(.placeholder)), alignment: input.alignment),
                height: lineHeight)
        }
    }

    /// The part that shows the text, between the views at the sides.
    private final class Words: UIView {
        let field = TextInput()
        override var component: Component? {
            (superview as? UITextField)?.prepare()
            return field
        }
    }
}

@MainActor @preconcurrency public protocol UITextFieldDelegate: NSObjectProtocol {
    func textFieldShouldBeginEditing(_ textField: UITextField) -> Bool
    func textFieldDidBeginEditing(_ textField: UITextField)
    func textFieldDidEndEditing(_ textField: UITextField)
    func textFieldDidChangeSelection(_ textField: UITextField)
    func textFieldShouldClear(_ textField: UITextField) -> Bool
    func textFieldShouldReturn(_ textField: UITextField) -> Bool
    func textField(
        _ textField: UITextField, shouldChangeCharactersIn range: NSRange, replacementString string: String
    ) -> Bool
}
extension UITextFieldDelegate {
    public func textFieldShouldBeginEditing(_ textField: UITextField) -> Bool { true }
    public func textFieldDidBeginEditing(_ textField: UITextField) {}
    public func textFieldDidEndEditing(_ textField: UITextField) {}
    public func textFieldDidChangeSelection(_ textField: UITextField) {}
    public func textFieldShouldClear(_ textField: UITextField) -> Bool { true }
    public func textFieldShouldReturn(_ textField: UITextField) -> Bool { true }
    public func textField(
        _ textField: UITextField, shouldChangeCharactersIn range: NSRange, replacementString string: String
    ) -> Bool { true }
}
