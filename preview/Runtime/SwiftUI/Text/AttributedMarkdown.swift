/// What Markdown says about words in a line.
public struct InlinePresentationIntent: OptionSet, Hashable, Sendable {
    public let rawValue: UInt
    public init(rawValue: UInt) { self.rawValue = rawValue }
    public static let emphasized = Self(rawValue: 1), stronglyEmphasized = Self(rawValue: 2), code = Self(rawValue: 4)
    public static let strikethrough = Self(rawValue: 32), softBreak = Self(rawValue: 64)
    public static let lineBreak = Self(rawValue: 128)
}

extension AttributedString {
    public struct MarkdownParsingOptions: Sendable {
        public enum InterpretedSyntax: Sendable { case full, inlineOnly, inlineOnlyPreservingWhitespace }
        public enum FailurePolicy: Sendable { case throwError, returnPartiallyParsedIfPossible }
        public var allowsExtendedAttributes: Bool, interpretedSyntax: InterpretedSyntax
        public var failurePolicy: FailurePolicy, languageCode: String?
        public init(
            allowsExtendedAttributes: Bool = false, interpretedSyntax: InterpretedSyntax = .full,
            failurePolicy: FailurePolicy = .throwError, languageCode: String? = nil
        ) {
            self.allowsExtendedAttributes = allowsExtendedAttributes
            self.interpretedSyntax = interpretedSyntax
            self.failurePolicy = failurePolicy
            self.languageCode = languageCode
        }
    }

    /// Reads bold, italic, code, struck out words and links. `Text` shows no headings or lists of an attributed string,
    /// so of those only the words stay.
    public init(markdown: String, options: MarkdownParsingOptions = .init(), baseURL: URL? = nil) throws {
        var words = markdown
        if options.interpretedSyntax == .full {
            // A line ends only at an empty one.
            words = markdown.split(separator: "\n\n").map { paragraph in
                paragraph.split(separator: "\n").map { line in
                    withoutMark(line.drop { $0 == " " })
                }.joined(separator: " ")
            }.joined()
        }
        self.init()
        for part in SwiftUI.markdown(Text.Seg(.plain(words), md: true)) {
            guard case .plain(let text) = part.k else { continue }
            var run = AttributedString(text)
            var intent: InlinePresentationIntent = []
            if part.weight != nil { intent.insert(.stronglyEmphasized) }
            if part.italic { intent.insert(.emphasized) }
            if part.strike { intent.insert(.strikethrough) }
            if part.code { intent.insert(.code) }
            if !intent.isEmpty { run.inlinePresentationIntent = intent }
            if let link = part.link {
                run.link = link.scheme == nil ? URL(string: link.absoluteString, relativeTo: baseURL) : link
            }
            self += run
        }
    }
    public init(
        markdown: Data, options: MarkdownParsingOptions = .init(), baseURL: URL? = nil
    ) throws { try self.init(markdown: String(decoding: markdown, as: UTF8.self), options: options, baseURL: baseURL) }
}

/// A line without what makes it a heading or part of a list.
private func withoutMark(_ line: Substring) -> String {
    let parts = line.split(separator: " ", maxSplits: 1)
    guard parts.count == 2, let mark = parts.first else { return String(line) }
    let isHeading = mark.count <= 6 && mark.allSatisfy { $0 == "#" }
    let isNumber = mark.count > 1 && mark.last == "." && mark.dropLast().allSatisfy(\.isNumber)
    return isHeading || isNumber || ["-", "*", "+"].contains(mark) ? String(parts[1]) : String(line)
}
