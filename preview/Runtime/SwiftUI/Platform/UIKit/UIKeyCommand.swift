public struct UIKeyModifierFlags: OptionSet, Hashable, Sendable {
    public let rawValue: Int
    public init(rawValue: Int) { self.rawValue = rawValue }
    public static let alphaShift = Self(rawValue: 1 << 16), shift = Self(rawValue: 1 << 17),
        control = Self(rawValue: 1 << 18), alternate = Self(rawValue: 1 << 19), command = Self(rawValue: 1 << 20)
}
/// A key that does something. The browser keeps the keyboard to itself, so nothing calls these yet.
@MainActor @preconcurrency open class UIKeyCommand: UICommand {
    nonisolated public static let inputUpArrow = "UIKeyInputUpArrow", inputDownArrow = "UIKeyInputDownArrow",
        inputLeftArrow = "UIKeyInputLeftArrow", inputRightArrow = "UIKeyInputRightArrow",
        inputEscape = "UIKeyInputEscape", inputPageUp = "UIKeyInputPageUp", inputPageDown = "UIKeyInputPageDown",
        inputHome = "UIKeyInputHome", inputEnd = "UIKeyInputEnd", inputDelete = "UIKeyInputDelete"
    public let input: String?, modifierFlags: UIKeyModifierFlags, action: Selector
    open var wantsPriorityOverSystemBehavior = false, discoverabilityTitle: String?
    public init(input: String, modifierFlags: UIKeyModifierFlags, action: Selector) {
        (self.input, self.modifierFlags, self.action) = (input, modifierFlags, action)
    }
}
