/// What is wrong with a shader, and where.
struct ShaderFailure: Error, Equatable {
    var line: Int, column: Int, message: String
}

struct ShaderToken: Equatable {
    enum Kind { case name, number, sign, end }
    var kind: Kind, text: String, line: Int, column: Int
}

/// Splits Metal code into tokens and puts in what `#define` gave a name to.
struct ShaderTokenizer {
    private static let signs = [
        "<<=", ">>=", "[[", "]]", "->", "++", "--", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "==", "!=", "<=",
        ">=", "&&", "||", "<<", ">>", "::",
    ]
    private let code: [Character]
    private var at = 0, line = 1, column = 1
    private var defined: [String: [ShaderToken]] = [:]

    static func tokens(of code: String) throws -> [ShaderToken] {
        var tokenizer = ShaderTokenizer(code: Array(code))
        return try tokenizer.all()
    }
    private init(code: [Character]) { self.code = code }

    private func peek(_ ahead: Int = 0) -> Character? { at + ahead < code.count ? code[at + ahead] : nil }
    private mutating func skip(_ count: Int = 1) {
        for _ in 0..<count where at < code.count {
            if code[at].isNewline { (line, column) = (line + 1, 1) } else { column += 1 }
            at += 1
        }
    }
    private mutating func take(while matches: (Character) -> Bool) -> String {
        let start = at
        while let c = peek(), matches(c) { skip() }
        return String(code[start..<at])
    }

    private mutating func all() throws -> [ShaderToken] {
        var tokens: [ShaderToken] = []
        while let token = try next() {
            if token.text == "#" {
                try directive(token)
            } else if token.kind == .name, let known = defined[token.text] {
                // Errors point at the use.
                tokens += known.map { .init(kind: $0.kind, text: $0.text, line: token.line, column: token.column) }
            } else {
                tokens.append(token)
            }
        }
        return tokens + [.init(kind: .end, text: "", line: line, column: column)]
    }

    private mutating func directive(_ sign: ShaderToken) throws {
        var words: [ShaderToken] = []
        while let c = peek(), !c.isNewline {
            if c == " " || c == "\t" { skip() } else if let t = try next(), t.line == sign.line { words.append(t) }
        }
        func fail(_ message: String) -> ShaderFailure {
            ShaderFailure(line: sign.line, column: sign.column, message: message)
        }
        switch words.first?.text {
        case "pragma": return
        case "include", "import":
            if words.dropFirst().first?.text != "<" { throw fail("Including files is not supported yet.") }
        case "define" where words.count > 1:
            let (name, value) = (words[1], words.dropFirst(2))
            if let open = value.first, open.text == "(", open.column == name.column + name.text.count {
                throw fail("#define with parameters is not supported yet. Use a function.")
            }
            defined[name.text] = value.flatMap { defined[$0.text] ?? [$0] }
        default: throw fail("#\(words.first?.text ?? "") is not supported yet.")
        }
    }

    private mutating func next() throws -> ShaderToken? {
        while let c = peek() {
            if c.isWhitespace {
                skip()
            } else if c == "/", peek(1) == "/" {
                _ = take { !$0.isNewline }
            } else if c == "/", peek(1) == "*" {
                skip(2)
                while peek() != nil, peek() != "*" || peek(1) != "/" { skip() }
                skip(2)
            } else {
                break
            }
        }
        guard let c = peek() else { return nil }
        var token = ShaderToken(kind: .sign, text: String(c), line: line, column: column)
        if c.isLetter || c == "_" {
            token.kind = .name
            token.text = take { $0.isLetter || $0.isNumber || $0 == "_" }
        } else if c.isNumber || c == "." && peek(1)?.isNumber == true {
            token.kind = .number
            token.text = number()
        } else {
            let sign = Self.signs.first { sign in sign.enumerated().allSatisfy { peek($0.offset) == $0.element } }
            token.text = sign ?? String(c)
            skip(token.text.count)
        }
        return token
    }
    private mutating func number() -> String {
        if peek() == "0", peek(1) == "x" || peek(1) == "X" { return take { $0.isHexDigit || "xXuU".contains($0) } }
        var last: Character = " "
        return take {
            defer { last = $0 }
            return $0.isNumber || $0 == "." || $0.isLetter || ($0 == "-" || $0 == "+") && (last == "e" || last == "E")
        }
    }
}
