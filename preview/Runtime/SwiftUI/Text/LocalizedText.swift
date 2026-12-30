/// One translation. See Specs/Text/Localization.md, and StringTables in the compiler, which writes them.
enum LocalizedText {
    /// Texts by plural form: zero, one, two, few, many, other.
    typealias Forms = [String: String]
    struct Variable {
        /// Which of the values it counts, from 1. Without it that follows from its place in the text.
        var position: Int?
        var forms: Forms
    }
    case plain(String)
    /// The whole text depends on the first number in it.
    case plural(Forms)
    /// `%#@name@` in the text stands for a variable.
    case variables(String, [String: Variable])

    init?(_ content: Any) {
        if let text = content as? String {
            self = .plain(text)
        } else if let entry = content as? [String: Any], let forms = entry["plural"] as? Forms {
            self = .plural(forms)
        } else if let entry = content as? [String: Any], let format = entry["format"] as? String {
            let variables = (entry["vars"] as? [String: [String: Any]] ?? [:]).mapValues {
                Variable(position: $0["arg"] as? Int, forms: $0["forms"] as? Forms ?? [:])
            }
            self = .variables(format, variables)
        } else {
            return nil
        }
    }

    /// Fills in the values.
    /// - Parameter language: The language of the text, which decides what counts as one or many.
    func filled(_ values: [Message.Value], language: String, _ locale: Locale) -> [Text.Seg] {
        switch self {
        case .plain(let text):
            // Without values there is nothing to fill in, and a percent sign is only that.
            return values.isEmpty ? [.init(.plain(text), md: true)] : fill(text, [:], values, language, locale)
        case .plural(let forms):
            let count = values.lazy.compactMap(\.number).first ?? 0
            return fill(Self.form(forms, count, language), [:], values, language, locale)
        case .variables(let text, let variables): return fill(text, variables, values, language, locale)
        }
    }

    private static func form(_ forms: Forms, _ count: Double, _ language: String) -> String {
        // iOS uses the form for zero in every language, also where grammar has none.
        if count == 0, let zero = forms["zero"] { return zero }
        let kind = Host.ask("plural", "\(language) \(count)") ?? "other"
        return forms[kind] ?? forms["other"] ?? ""
    }

    private func fill(
        _ format: String, _ variables: [String: Variable], _ values: [Message.Value], _ language: String,
        _ locale: Locale, counted: Int? = nil
    ) -> [Text.Seg] {
        var out: [Text.Seg] = []
        var literal = ""
        func flush() {
            if !literal.isEmpty { out.append(.init(.plain(literal), md: true)) }
            literal = ""
        }
        var next = 0
        for piece in FormatPiece.all(in: format) {
            switch piece {
            case .text(let text): literal += text
            case .variable(let name, let position):
                next += 1
                guard let variable = variables[name] else { continue }
                let position = variable.position ?? position ?? next
                let count = values.indices.contains(position - 1) ? values[position - 1].number ?? 0 : 0
                flush()
                out += fill(
                    Self.form(variable.forms, count, language), [:], values, language, locale, counted: position)
            case .value(let specifier, let position):
                next += 1
                let position = position ?? counted ?? next
                guard values.indices.contains(position - 1) else { continue }
                flush()
                out += values[position - 1].segs(specifier, locale)
            }
        }
        flush()
        return out
    }

    /// The text for code that fills in the values itself, as with `String(format:)`.
    func format(language: String) -> String {
        switch self {
        case .plain(let text): return text
        case .plural, .variables:
            // iOS hides the forms in the string it returns. Here the text of the form for many finds them again.
            var text = ""
            switch self {
            case .plural(let forms): text = forms["other"] ?? ""
            case .variables(let format, let variables):
                for piece in FormatPiece.all(in: format) {
                    switch piece {
                    case .text(let part): text += part.replacingOccurrences(of: "%", with: "%%")
                    case .variable(let name, _):
                        text += (variables[name]?.forms["other"] ?? "").replacingOccurrences(of: "%arg", with: "%lld")
                    case .value(let specifier, let position):
                        text += "%" + (position.map { "\($0)$" } ?? "") + specifier.dropFirst()
                    }
                }
            case .plain: break
            }
            Self.behind[text] = (self, language)
            return text
        }
    }
    nonisolated(unsafe) static var behind: [String: (text: LocalizedText, language: String)] = [:]
}

/// A part of a text such as "%1$@ has %lld bags".
enum FormatPiece: Equatable {
    case text(String)
    /// How to show a value, without its position: "%lld". A position counts from 1.
    case value(String, Int?)
    case variable(String, Int?)

    static func all(in format: String) -> [FormatPiece] {
        var pieces: [FormatPiece] = []
        var literal = ""
        let letters = Array(format.unicodeScalars)
        var i = 0
        func digits(_ from: Int) -> Int {
            var end = from
            while end < letters.count, ("0"..."9").contains(letters[end]) { end += 1 }
            return end
        }
        func text(_ range: Range<Int>) -> String {
            var text = String.UnicodeScalarView()
            text.append(contentsOf: letters[range])
            return String(text)
        }
        /// Reads what follows a percent sign and returns where it ends.
        func read(_ start: Int) -> (FormatPiece, Int)? {
            var at = start
            var position: Int?
            let end = digits(at)
            if end > at, end < letters.count, letters[end] == "$" {
                position = Int(text(at..<end))
                at = end + 1
            }
            let specifier = at
            if at + 1 < letters.count, letters[at] == "#", letters[at + 1] == "@" {
                guard let close = letters[(at + 2)...].firstIndex(of: "@") else { return nil }
                return (.variable(text((at + 2)..<close), position), close + 1)
            }
            if at + 2 < letters.count, text(at..<(at + 3)) == "arg" { return (.value("%arg", position), at + 3) }
            while at < letters.count, "-+ 0#'".unicodeScalars.contains(letters[at]) { at += 1 }
            at = digits(at)
            if at < letters.count, letters[at] == "." { at = digits(at + 1) }
            while at < letters.count, "hlqzjtL".unicodeScalars.contains(letters[at]) { at += 1 }
            guard at < letters.count, "@dDiuUxXoOfFeEgGaAcCsSp".unicodeScalars.contains(letters[at]) else { return nil }
            return (.value("%" + text(specifier..<(at + 1)), position), at + 1)
        }
        while i < letters.count {
            guard letters[i] == "%" else {
                literal.unicodeScalars.append(letters[i])
                i += 1
                continue
            }
            if i + 1 < letters.count, letters[i + 1] == "%" {
                literal += "%"
                i += 2
            } else if let (piece, end) = read(i + 1) {
                if !literal.isEmpty { pieces.append(.text(literal)) }
                literal = ""
                pieces.append(piece)
                i = end
            } else {
                literal += "%"
                i += 1
            }
        }
        if !literal.isEmpty { pieces.append(.text(literal)) }
        return pieces
    }
}
