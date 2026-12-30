extension ShaderTranslator {
    /// The statements up to the closing brace, with a scope of their own.
    mutating func block() throws -> String {
        try expect("{")
        scopes.append([:])
        defer { scopes.removeLast() }
        var text = ""
        while !takes("}") {
            if token.kind == .end { throw failure("Expected '}'.") }
            text += try statement()
        }
        return text
    }
    private mutating func body() throws -> String {
        if token.text == "{" { return "{\n" + (try block()) + "}\n" }
        scopes.append([:])
        defer { scopes.removeLast() }
        return "{\n" + (try statement()) + "}\n"
    }

    private mutating func statement() throws -> String {
        switch token.text {
        case ";":
            take()
            return ""
        case "{": return "{\n" + (try block()) + "}\n"
        case "if":
            take()
            var text = "if " + (try condition()) + " " + (try body())
            if takes("else") { text += "else " + (token.text == "if" ? try statement() : try body()) }
            return text
        case "while":
            take()
            return "while " + (try condition()) + " " + (try body())
        case "for": return try loop()
        case "do", "switch", "goto": throw failure("'\(token.text)' is not supported yet.")
        case "break", "continue":
            let word = take().text
            try expect(";")
            return word + ";\n"
        case "return":
            take()
            if takes(";") { return "return;\n" }
            let value = try initialValue(result)
            try expect(";")
            return "return \(value);\n"
        case "discard_fragment":
            take()
            for sign in ["(", ")", ";"] { try expect(sign) }
            return "discard;\n"
        default:
            let text = try simple()
            try expect(";")
            return text.map { $0 + ";\n" }.joined()
        }
    }

    private mutating func condition() throws -> String {
        try expect("(")
        let place = token
        let value = try expression()
        try expect(")")
        return "(" + (try convert(value, to: .bool, at: place)) + ")"
    }

    private mutating func loop() throws -> String {
        take()
        try expect("(")
        scopes.append([:])
        defer { scopes.removeLast() }
        func one(_ list: [String]) throws -> String {
            if list.count > 1 { throw failure("Only one variable is supported in a loop.") }
            return list.first ?? ""
        }
        let start = token.text == ";" ? "" : try one(simple())
        try expect(";")
        let place = token
        let test = token.text == ";" ? "" : try convert(expression(), to: .bool, at: place)
        try expect(";")
        let step = token.text == ")" ? "" : try one(simple())
        try expect(")")
        return "for (\(start); \(test); \(step)) " + (try body())
    }

    /// Declarations, assignments and calls. One declaration can make several variables.
    private mutating func simple() throws -> [String] {
        if startsType {
            _ = skipQualifiers()
            if takes("auto") {
                let name = try name()
                try expect("=")
                let value = try expression()
                scopes[scopes.count - 1][name] = Symbol(text: name + "_", type: value.type)
                return ["var \(name)_: \(value.type.name) = \(value.text)"]
            }
            let type = try type()
            var list: [String] = []
            repeat {
                let name = try name()
                list.append("var " + (try variable(name, type)))
            } while takes(",")
            return list
        }
        let place = token
        if token.text == "++" || token.text == "--" {
            let sign = String(take().text.prefix(1))
            let target = try unary()
            return [try assign(target, sign, Expression(text: "1", type: .int, isLiteral: true), at: place)]
        }
        let target = try expression()
        let sign = token.text
        if sign == "++" || sign == "--" {
            take()
            let one = Expression(text: "1", type: .int, isLiteral: true)
            return [try assign(target, String(sign.prefix(1)), one, at: place)]
        }
        if sign == "=" {
            take()
            let value = Expression(text: try initialValue(target.type), type: target.type)
            return [try assign(target, nil, value, at: place)]
        }
        if sign.count > 1, sign.hasSuffix("="), !["==", "!=", "<=", ">="].contains(sign) {
            take()
            return [try assign(target, String(sign.dropLast()), expression(), at: place)]
        }
        guard target.isCall else { throw failure("This does nothing.", at: place) }
        return [target.type == .void ? target.text : "_ = " + target.text]
    }

    /// Declares a variable and reads its first value, if it has one.
    mutating func variable(_ name: String, _ type: ShaderType, isConstant: Bool = false) throws -> String {
        let place = token
        var type = try lengths(type)
        var value = ""
        if takes("=") || token.text == "{" {
            if case .array(let element, -1) = type {
                let values = try list { _ in element }
                type = .array(element, values.count)
                value = " = \(type.name)(\(values.joined(separator: ", ")))"
            } else {
                value = " = " + (try initialValue(type))
            }
        } else if isConstant {
            throw failure("A constant needs a value.", at: place)
        }
        if case .array(_, -1) = type { throw failure("The array needs a length.", at: place) }
        scopes[scopes.count - 1][name] = Symbol(text: name + "_", type: type, isConstant: isConstant)
        return "\(name)_: \(type.name)\(value)"
    }

    /// An expression, or a list in braces that fills an array, a struct or a vector.
    private mutating func initialValue(_ type: ShaderType) throws -> String {
        let place = token
        guard token.text == "{" else { return try convert(expression(), to: type, at: place) }
        switch type {
        case .array(let element, let count):
            var values = try list { _ in element }
            if values.count > count { throw failure("The list is longer than the array.", at: place) }
            values += Array(repeating: element.name + "()", count: count - values.count)
            return "\(type.name)(\(values.joined(separator: ", ")))"
        case .structure(let name):
            let members = structures[name] ?? []
            var values = try list { $0 < members.count ? members[$0].type : nil }
            values += members.dropFirst(values.count).map { $0.type.name + "()" }
            return "\(type.name)(\(values.joined(separator: ", ")))"
        case .scalar(let s), .vector(let s, _):
            return "\(type.name)(\((try list { _ in .scalar(s) }).joined(separator: ", ")))"
        default: throw failure("A list cannot become a \(type.metalName).", at: place)
        }
    }
    private mutating func list(_ type: (Int) -> ShaderType?) throws -> [String] {
        try expect("{")
        var values: [String] = []
        while !takes("}") {
            guard let wanted = type(values.count) else { throw failure("The list has too many values.") }
            values.append(try initialValue(wanted))
            if token.text != "}" { try expect(",") }
        }
        return values
    }

    private func assign(
        _ target: Expression, _ sign: String?, _ value: Expression, at place: ShaderToken
    ) throws -> String {
        guard target.isPlace else { throw failure("This cannot be changed.", at: place) }
        var value = value
        if let sign { value = try combine(target, sign, value, at: place) }
        let text = try convert(value, to: target.type, at: place)
        guard let (base, type, letters) = target.swizzle, letters.count > 1, case .vector(_, let n) = type else {
            return "\(target.text) = \(text)"
        }
        // WGSL can only set one part at a time, so this sets the whole vector.
        let order = letters.map {
            "xyzwrgba".distance(from: "xyzwrgba".startIndex, to: "xyzwrgba".firstIndex(of: $0)!) % 4
        }
        let parts = (0..<n).map { i in
            order.firstIndex(of: i).map { "(\(text)).\(Array("xyzw")[$0])" } ?? "\(base).\(Array("xyzw")[i])"
        }
        return "\(base) = \(type.name)(\(parts.joined(separator: ", ")))"
    }
}
