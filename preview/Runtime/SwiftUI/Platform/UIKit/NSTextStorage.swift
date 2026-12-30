/// The text of a text view, which changes with it.
public final class NSTextStorage: NSMutableAttributedString, @unchecked Sendable {
    /// Hears about every change, or about several at once after `endEditing`.
    var changed: () -> Void = {}
    private var edits = 0, hasChanged = false
    private func change() {
        if edits > 0 { hasChanged = true } else { changed() }
    }
    public override func beginEditing() { edits += 1 }
    public override func endEditing() {
        edits -= 1
        guard edits == 0, hasChanged else { return }
        hasChanged = false
        changed()
    }
    public override func replaceCharacters(in range: NSRange, with text: String) {
        super.replaceCharacters(in: range, with: text)
        change()
    }
    public override func replaceCharacters(in range: NSRange, with text: NSAttributedString) {
        super.replaceCharacters(in: range, with: text)
        change()
    }
    public override func deleteCharacters(in range: NSRange) {
        super.deleteCharacters(in: range)
        change()
    }
    public override func setAttributes(_ all: [NSAttributedString.Key: Any]?, range: NSRange) {
        super.setAttributes(all, range: range)
        change()
    }
    public override func addAttribute(_ name: NSAttributedString.Key, value: Any, range: NSRange) {
        super.addAttribute(name, value: value, range: range)
        change()
    }
    public override func addAttributes(_ all: [NSAttributedString.Key: Any], range: NSRange) {
        super.addAttributes(all, range: range)
        change()
    }
    public override func removeAttribute(_ name: NSAttributedString.Key, range: NSRange) {
        super.removeAttribute(name, range: range)
        change()
    }
}

/// Where a text view puts its lines.
public final class NSTextContainer: NSObject {
    var changed: () -> Void = {}
    public var size: CGSize
    /// Room before and after each line.
    public var lineFragmentPadding: CGFloat = 5 { didSet { changed() } }
    public init(size: CGSize) { self.size = size }
}
