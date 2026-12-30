/// Finds links, email addresses and phone numbers. iOS finds dates and street addresses, too.
public final class NSDataDetector: NSObject, @unchecked Sendable {
    public let checkingTypes: NSTextCheckingResult.CheckingType.RawValue
    private let expressions: [NSRegularExpression]
    public init(types: NSTextCheckingResult.CheckingType.RawValue) throws {
        checkingTypes = types
        let wanted = NSTextCheckingResult.CheckingType(rawValue: types)
        var patterns: [String] = []
        if wanted.contains(.link) {
            patterns.append(
                #"(?:https?://|www\.)[^\s<>"]*[^\s<>".,;:!?)\]']|[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}"#
                    + #"|\b(?:[A-Z0-9-]+\.)+(?:com|org|net|io|dev|app|edu|gov|co|me|ai)\b(?:/[^\s<>"]*[^\s<>".,;:!?)\]'])?"#
            )
        }
        if wanted.contains(.phoneNumber) { patterns.append(#"\+?\(?\d{1,4}\)?(?:[ .-]?\(?\d{2,4}\)?){2,4}"#) }
        expressions = try patterns.map { try NSRegularExpression(pattern: $0, options: .caseInsensitive) }
    }
    public func matches(
        in text: String, options: NSRegularExpression.MatchingOptions = [], range: NSRange
    ) -> [NSTextCheckingResult] {
        expressions.flatMap { $0.matches(in: text, options: options, range: range) }
            .sorted { $0.range.location < $1.range.location }
    }
    public func firstMatch(
        in text: String, options: NSRegularExpression.MatchingOptions = [], range: NSRange
    ) -> NSTextCheckingResult? { matches(in: text, options: options, range: range).first }
    public func numberOfMatches(
        in text: String, options: NSRegularExpression.MatchingOptions = [], range: NSRange
    ) -> Int { matches(in: text, options: options, range: range).count }
    public func enumerateMatches(
        in text: String, options: NSRegularExpression.MatchingOptions = [], range: NSRange,
        using block: (NSTextCheckingResult?, NSRegularExpression.MatchingFlags, UnsafeMutablePointer<ObjCBool>) -> Void
    ) {
        var stop: ObjCBool = false
        for match in matches(in: text, options: options, range: range) where !stop.boolValue { block(match, [], &stop) }
    }
}
