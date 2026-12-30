/// Reads the text format of `NSPredicate`, such as `name CONTAINS[c] %@ AND NOT (count > 3)`.
struct PredicateParser {
    private enum Token: Equatable {
        case word(String), text(String), number(Double), sign(String), argument(Int), variable(String), end
    }
    private var tokens: [Token] = [], place = 0
    private let format: String, given: [Any]

    init(_ format: String, _ given: [Any]) {
        (self.format, self.given) = (format, given)
        split()
    }

    /// Apple raises an exception here, which ends the app with this text.
    private func fail() -> Never { fatalError("Unable to parse the format string \"\(format)\"") }

    // MARK: Words

    private mutating func split() {
        let all = Array(format)
        var (i, argument) = (0, 0)
        func isPart(_ c: Character) -> Bool { c.isLetter || c.isNumber || c == "_" || c == "." || c == "@" }
        func word() -> String {
            let start = i
            while i < all.count, isPart(all[i]) { i += 1 }
            return String(all[start..<i])
        }
        func next() -> Any {
            guard argument < given.count else { fail() }
            defer { argument += 1 }
            return given[argument]
        }
        while i < all.count {
            let c = all[i]
            if c.isWhitespace {
                i += 1
            } else if c == "\"" || c == "'" {
                var text = ""
                i += 1
                while i < all.count, all[i] != c {
                    if all[i] == "\\", i + 1 < all.count { i += 1 }
                    text.append(all[i])
                    i += 1
                }
                i += 1
                tokens.append(.text(text))
            } else if c == "%", i + 1 < all.count, all[i + 1] == "K" {
                i += 2
                tokens.append(.word("\(NamedValue.plain(next()) ?? "")" + word()))
            } else if c == "%", i + 1 < all.count, all[i + 1] == "@" || all[i + 1].isLetter {
                i += 1
                // Lengths such as `ll` say nothing about a value that knows its type.
                while i < all.count, "lhqzt".contains(all[i]) { i += 1 }
                i += 1
                _ = next()
                tokens.append(.argument(argument - 1))
            } else if c.isNumber || c == "." && i + 1 < all.count && all[i + 1].isNumber {
                let start = i
                while i < all.count, all[i].isNumber || all[i] == "." || all[i] == "e" { i += 1 }
                guard let number = Double(String(all[start..<i])) else { fail() }
                tokens.append(.number(number))
            } else if c == "$" {
                i += 1
                let name = word()
                let end = name.firstIndex(of: ".") ?? name.endIndex
                tokens.append(.variable(String(name[..<end])))
                if end < name.endIndex { tokens.append(.word(String(name[end...]))) }
            } else if c == "#" {
                i += 1
                tokens.append(.word(word()))
            } else if isPart(c) {
                tokens.append(.word(word()))
            } else {
                let two = String(all[i..<min(i + 2, all.count)])
                let isLong = ["==", "!=", "<>", "<=", ">=", "=<", "=>", "&&", "||", ":="].contains(two)
                tokens.append(.sign(isLong ? two : String(c)))
                i += isLong ? 2 : 1
            }
        }
        tokens.append(.end)
    }

    private var now: Token { tokens[place] }
    private mutating func take(_ signs: String...) -> String? {
        guard case .sign(let sign) = now, signs.contains(sign) else { return nil }
        place += 1
        return sign
    }
    private mutating func take(word words: String...) -> String? {
        guard case .word(let word) = now, words.contains(word.uppercased()) else { return nil }
        place += 1
        return word.uppercased()
    }
    private mutating func expect(_ sign: String) { if take(sign) == nil { fail() } }

    // MARK: Conditions

    mutating func predicate() -> NSPredicate {
        let all = either()
        if now != .end { fail() }
        return all
    }
    private mutating func either() -> NSPredicate {
        var all = [both()]
        while take(word: "OR") != nil || take("||") != nil { all.append(both()) }
        return all.count == 1 ? all[0] : NSCompoundPredicate(orPredicateWithSubpredicates: all)
    }
    private mutating func both() -> NSPredicate {
        var all = [not()]
        while take(word: "AND") != nil || take("&&") != nil { all.append(not()) }
        return all.count == 1 ? all[0] : NSCompoundPredicate(andPredicateWithSubpredicates: all)
    }
    private mutating func not() -> NSPredicate {
        if take(word: "NOT") != nil || take("!") != nil {
            return NSCompoundPredicate(notPredicateWithSubpredicate: not())
        }
        if take(word: "TRUEPREDICATE") != nil { return NSPredicate(value: true) }
        if take(word: "FALSEPREDICATE") != nil { return NSPredicate(value: false) }
        // A parenthesis starts a condition or a calculation. Only what follows it tells.
        let start = place
        if take("(") != nil, isCondition(from: start) {
            let inside = either()
            expect(")")
            return inside
        }
        place = start
        return comparison()
    }
    /// Whether what is in the parentheses compares something.
    private func isCondition(from start: Int) -> Bool {
        let words: Set = [
            "CONTAINS", "BEGINSWITH", "ENDSWITH", "LIKE", "MATCHES", "IN", "BETWEEN", "TRUEPREDICATE",
            "FALSEPREDICATE",
        ]
        var depth = 0
        for token in tokens[start...] {
            switch token {
            case .sign("("): depth += 1
            case .sign(")"):
                depth -= 1
                if depth == 0 { return false }
            case .sign(let sign) where ["=", "==", "!=", "<>", "<", "<=", ">", ">=", "=<", "=>"].contains(sign):
                return true
            case .word(let word) where words.contains(word.uppercased()): return true
            default: continue
            }
        }
        return false
    }

    private mutating func comparison() -> NSPredicate {
        let start = take(word: "ANY", "SOME", "ALL", "NONE")
        let left = sum()
        let type = comparisonType()
        var options: NSComparisonPredicate.Options = []
        if take("[") != nil {
            guard case .word(let marks) = now else { fail() }
            place += 1
            if marks.lowercased().contains("c") { options.insert(.caseInsensitive) }
            if marks.lowercased().contains("d") { options.insert(.diacriticInsensitive) }
            expect("]")
        }
        let result = NSComparisonPredicate(
            leftExpression: left, rightExpression: sum(),
            modifier: start == nil ? .direct : start == "ALL" ? .all : .any, type: type, options: options)
        return start == "NONE" ? NSCompoundPredicate(notPredicateWithSubpredicate: result) : result
    }
    private mutating func comparisonType() -> NSComparisonPredicate.Operator {
        defer { place += 1 }
        switch now {
        case .sign("="), .sign("=="): return .equalTo
        case .sign("!="), .sign("<>"): return .notEqualTo
        case .sign("<"): return .lessThan
        case .sign("<="), .sign("=<"): return .lessThanOrEqualTo
        case .sign(">"): return .greaterThan
        case .sign(">="), .sign("=>"): return .greaterThanOrEqualTo
        case .word(let word):
            switch word.uppercased() {
            case "CONTAINS": return .contains
            case "BEGINSWITH": return .beginsWith
            case "ENDSWITH": return .endsWith
            case "LIKE": return .like
            case "MATCHES": return .matches
            case "IN": return .in
            case "BETWEEN": return .between
            default: fail()
            }
        default: fail()
        }
    }

    // MARK: Values

    private mutating func sum() -> NSExpression {
        var left = product()
        while let sign = take("+", "-") {
            left = NSExpression(
                forFunction: sign == "+" ? "add:to:" : "from:subtract:", arguments: [left, product()])
        }
        return left
    }
    private mutating func product() -> NSExpression {
        var left = value()
        while let sign = take("*", "/") {
            left = NSExpression(
                forFunction: sign == "*" ? "multiply:by:" : "divide:by:", arguments: [left, value()])
        }
        return left
    }
    private mutating func value() -> NSExpression {
        let token = now
        place += 1
        switch token {
        case .text(let text): return NSExpression(forConstantValue: text)
        case .number(let number):
            return NSExpression(forConstantValue: Int(exactly: number).map { $0 as Any } ?? number)
        case .argument(let index):
            return given[index] as? NSExpression ?? NSExpression(forConstantValue: given[index])
        case .variable(let name): return path(after: NSExpression(forVariable: name))
        case .sign("-"): return NSExpression(forFunction: "from:subtract:", arguments: [0, value()])
        case .sign("("):
            let inside = sum()
            expect(")")
            return inside
        case .sign("{"):
            var all: [NSExpression] = []
            while take("}") == nil {
                all.append(sum())
                if take(",") == nil {
                    expect("}")
                    break
                }
            }
            return NSExpression(forAggregate: all)
        case .word(let word): return named(word)
        default: fail()
        }
    }
    private mutating func named(_ word: String) -> NSExpression {
        if now == .sign("(") { return word.uppercased() == "SUBQUERY" ? subquery() : call(word) }
        switch word.uppercased() {
        case "NULL", "NIL": return NSExpression(forConstantValue: nil)
        case "TRUE", "YES": return NSExpression(forConstantValue: true)
        case "FALSE", "NO": return NSExpression(forConstantValue: false)
        case "SELF": return .expressionForEvaluatedObject()
        default: return NSExpression(forKeyPath: word)
        }
    }
    private mutating func call(_ name: String) -> NSExpression {
        expect("(")
        var all: [NSExpression] = []
        while take(")") == nil {
            all.append(sum())
            if take(",") == nil {
                expect(")")
                break
            }
        }
        return NSExpression(forFunction: name == "now" ? name : name + ":", arguments: all)
    }
    /// `SUBQUERY(items, $item, $item.isDone == YES).@count`
    private mutating func subquery() -> NSExpression {
        expect("(")
        let list = sum()
        expect(",")
        guard case .variable(let name) = now else { fail() }
        place += 1
        expect(",")
        let condition = either()
        expect(")")
        return path(
            after: NSExpression(.subquery, "SUBQUERY(\(list), $\(name), \(condition))") { object, values in
                list.value(object, values).flatMap(NamedValue.members)?.filter {
                    condition.holds(object, values.merging([name: $0]) { $1 })
                }
            })
    }
    /// `$item.name` and `SUBQUERY(…).@count` go on after what the variable or the list holds.
    private mutating func path(after start: NSExpression) -> NSExpression {
        guard case .word(let rest) = now, rest.hasPrefix(".") else { return start }
        place += 1
        return NSExpression(.keyPath, "\(start)\(rest)") { object, values in
            NamedValue.at(rest, of: start.value(object, values))
        }
    }
}
