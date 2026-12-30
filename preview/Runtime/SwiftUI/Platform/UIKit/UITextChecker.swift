/// Knows no words, because browsers do not share their dictionaries. So it finds no mistakes.
@MainActor @preconcurrency open class UITextChecker: NSObject {
    public static let availableLanguages = ["en"]
    open var ignoredWords: [String]?
    open func rangeOfMisspelledWord(
        in text: String, range: NSRange, startingAt: Int, wrap: Bool, language: String
    ) -> NSRange {
        Host.warn("UITextChecker has no dictionary in the preview, so every word counts as spelled right")
        return NSRange(location: NSNotFound, length: 0)
    }
    open func guesses(forWordRange range: NSRange, in text: String?, language: String) -> [String]? { [] }
    open func completions(forPartialWordRange range: NSRange, in text: String?, language: String) -> [String]? { [] }
    open func ignoreWord(_ word: String) { ignoredWords = (ignoredWords ?? []) + [word] }
    public static func hasLearnedWord(_ word: String) -> Bool { false }
    public static func learnWord(_ word: String) {}
    public static func unlearnWord(_ word: String) {}
}
