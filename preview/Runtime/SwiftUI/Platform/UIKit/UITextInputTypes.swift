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
