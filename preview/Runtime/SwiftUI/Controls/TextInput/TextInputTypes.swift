enum FieldKind { case automatic, plain, rounded }

public struct _FieldStyle: Sendable {
    let k: FieldKind
    public static let automatic = Self(k: .automatic), plain = Self(k: .plain), roundedBorder = Self(k: .rounded)
}

public struct RoundedBorderTextFieldStyle { public init() {} }

public struct PlainTextFieldStyle { public init() {} }

public struct SubmitLabel: Sendable {
    let s: String
    public static let done = Self(s: "done"), go = Self(s: "go"), send = Self(s: "send"), search = Self(s: "search"),
        next = Self(s: "next"), `return` = Self(s: "enter"), join = Self(s: "go"), route = Self(s: "go"),
        `continue` = Self(s: "next")
}

public struct SubmitTriggers: OptionSet, Sendable {
    public let rawValue: Int
    public init(rawValue: Int) { self.rawValue = rawValue }
    public static let text = Self(rawValue: 1), search = Self(rawValue: 2)
}

public struct TextInputAutocapitalization: Sendable {
    let on: Bool
    public static let never = Self(on: false), words = Self(on: true), sentences = Self(on: true),
        characters = Self(on: true)
}

public struct ScrollDismissesKeyboardMode: Sendable {
    let isNever: Bool
    public static let automatic = Self(isNever: false), immediately = automatic, interactively = automatic,
        never = Self(isNever: true)
}
