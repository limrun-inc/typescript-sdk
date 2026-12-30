public enum UIKeyboardType: Int, Sendable {
    case `default`, asciiCapable, numbersAndPunctuation, URL, numberPad, phonePad, namePhonePad, emailAddress,
        decimalPad, twitter, webSearch, asciiCapableNumberPad
    /// The page's name for the keyboard.
    var inputMode: String {
        switch self {
        case .numberPad, .asciiCapableNumberPad: "numeric"
        case .decimalPad: "decimal"
        case .emailAddress: "email"
        case .phonePad: "tel"
        case .URL: "url"
        case .webSearch: "search"
        default: "text"
        }
    }
}

public struct UITextContentType: Sendable {
    let s: String
    public static let username = Self(s: "username"), password = Self(s: "current-password"),
        newPassword = Self(s: "new-password"), emailAddress = Self(s: "email"), name = Self(s: "name"),
        telephoneNumber = Self(s: "tel"), oneTimeCode = Self(s: "one-time-code"), URL = Self(s: "url"),
        givenName = Self(s: "given-name"), familyName = Self(s: "family-name"), postalCode = Self(s: "postal-code"),
        fullStreetAddress = Self(s: "street-address"), addressCity = Self(s: "address-level2"),
        creditCardNumber = Self(s: "cc-number")
}

public enum UITextAutocapitalizationType: Sendable { case none, words, sentences, allCharacters }

public enum UITextAutocorrectionType: Int, Sendable { case `default`, no, yes }
public enum UIReturnKeyType: Int, Sendable {
    case `default`, go, google, join, next, route, search, send, yahoo, done, emergencyCall, `continue`
    var enterKey: String {
        switch self {
        case .go, .join, .route, .continue: "go"
        case .next: "next"
        case .search, .google, .yahoo: "search"
        case .send: "send"
        case .done: "done"
        case .default, .emergencyCall: ""
        }
    }
}

public enum UITextSpellCheckingType: Int, Sendable { case `default`, no, yes }
public enum UITextSmartQuotesType: Int, Sendable { case `default`, no, yes }
public enum UITextSmartDashesType: Int, Sendable { case `default`, no, yes }
public enum UITextSmartInsertDeleteType: Int, Sendable { case `default`, no, yes }
public enum UITextInlinePredictionType: Int, Sendable { case `default`, no, yes }

/// A place between two letters.
@MainActor @preconcurrency open class UITextPosition: NSObject {
    let offset: Int
    init(_ offset: Int) { self.offset = offset }
    open override func isEqual(_ other: Any?) -> Bool { (other as? UITextPosition)?.offset == offset }
}
@MainActor @preconcurrency open class UITextRange: NSObject {
    let range: NSRange
    init(_ range: NSRange) { self.range = range }
    open var start: UITextPosition { UITextPosition(range.location) }
    open var end: UITextPosition { UITextPosition(range.location + range.length) }
    open var isEmpty: Bool { range.length == 0 }
    open override func isEqual(_ other: Any?) -> Bool { (other as? UITextRange)?.range == range }
}
public final class UITextSelectionRect: NSObject {
    public let rect: CGRect
    init(_ rect: CGRect) { self.rect = rect }
}

/// Takes letters one after the other.
@MainActor @preconcurrency public protocol UIKeyInput: AnyObject {
    var hasText: Bool { get }
    func insertText(_ text: String)
    func deleteBackward()
}
/// Can say where each letter stands.
@MainActor @preconcurrency public protocol UITextInput: UIKeyInput {
    var beginningOfDocument: UITextPosition { get }
    var endOfDocument: UITextPosition { get }
    var selectedTextRange: UITextRange? { get set }
    var markedTextRange: UITextRange? { get }
    func position(from position: UITextPosition, offset: Int) -> UITextPosition?
    func offset(from: UITextPosition, to: UITextPosition) -> Int
    func textRange(from: UITextPosition, to: UITextPosition) -> UITextRange?
    func text(in range: UITextRange) -> String?
    func replace(_ range: UITextRange, withText text: String)
    func caretRect(for position: UITextPosition) -> CGRect
    func firstRect(for range: UITextRange) -> CGRect
    func selectionRects(for range: UITextRange) -> [UITextSelectionRect]
    func closestPosition(to point: CGPoint) -> UITextPosition?
}
