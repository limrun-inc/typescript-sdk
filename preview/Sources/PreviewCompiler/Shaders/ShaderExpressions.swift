extension ShaderTranslator {
    /// A piece of WGSL and what it is.
    struct Expression {
        var text: String, type: ShaderType
        /// Made of plain numbers only. WGSL turns these into whatever type is needed.
        var isLiteral = false
        /// Whether it can be assigned to.
        var isPlace = false
        var isCall = false
        /// For parts of a vector such as `a.xy`: the vector and the letters.
        var swizzle: (String, ShaderType, String)?
    }

    // MARK: Types

    /// C converts numbers on its own. WGSL wants to be told.
    func convert(_ e: Expression, to type: ShaderType, at place: ShaderToken) throws -> String {
        if e.type == type { return e.text }
        switch (e.type, type) {
        case (.scalar, .scalar(let to)):
            if e.isLiteral, to != .bool, e.type != .float || to == .float { return e.text }
            return "\(type.name)(\(e.text))"
        case (.scalar, .vector(let to, _)):
            return "\(type.name)(\(try convert(e, to: .scalar(to), at: place)))"
        default:
            throw failure("\(e.type.metalName) cannot be used as \(type.metalName).", at: place)
        }
    }
    /// The type that both sides of an operator become.
    private func common(_ a: ShaderType, _ b: ShaderType, at place: ShaderToken) throws -> ShaderType {
        switch (a, b) {
        case (.scalar(let x), .scalar(let y)): return .scalar(x.rawValue > y.rawValue ? x : y)
        case (.vector, .scalar): return a
        case (.scalar, .vector): return b
        default:
            if a == b { return a }
            throw failure("\(a.metalName) and \(b.metalName) do not fit together.", at: place)
        }
    }

    func combine(_ a: Expression, _ sign: String, _ b: Expression, at place: ShaderToken) throws -> Expression {
        func both(_ type: ShaderType) throws -> (String, String) {
            (try convert(a, to: type, at: place), try convert(b, to: type, at: place))
        }
        let isLiteral = a.isLiteral && b.isLiteral
        switch sign {
        case "&&", "||":
            let (x, y) = try both(.bool)
            return Expression(text: "(\(x) \(sign) \(y))", type: .bool)
        case "<<", ">>":
            guard let s = a.type.element, s == .int || s == .uint else { break }
            let amount = try convert(b, to: a.type.with(.uint), at: place)
            return Expression(text: "(\(a.text) \(sign) \(amount))", type: a.type)
        case "==", "!=", "<", ">", "<=", ">=":
            let type = try common(a.type, b.type, at: place)
            let (x, y) = try both(type)
            return Expression(text: "(\(x) \(sign) \(y))", type: type.with(.bool))
        default: break
        }
        let text = "(\(a.text) \(sign) \(b.text))"
        if sign == "*" {
            switch (a.type, b.type) {
            case (.matrix(let c, let r), .vector(.float, let n)) where n == c:
                return Expression(text: text, type: .vector(.float, r))
            case (.vector(.float, let n), .matrix(let c, let r)) where n == r:
                return Expression(text: text, type: .vector(.float, c))
            case (.matrix(let k, let r), .matrix(let c, let n)) where n == k:
                return Expression(text: text, type: .matrix(c, r))
            case (.matrix, .scalar):
                return Expression(text: "(\(a.text) * \(try convert(b, to: .float, at: place)))", type: a.type)
            case (.scalar, .matrix):
                return Expression(text: "(\(try convert(a, to: .float, at: place)) * \(b.text))", type: b.type)
            default: break
            }
        }
        if case .matrix = a.type, a.type == b.type, sign == "+" || sign == "-" {
            return Expression(text: text, type: a.type)
        }
        var type = try common(a.type, b.type, at: place)
        if type.element == .bool { type = type.with(.int) }
        if sign == "%", type.element == .float { throw failure("Use fmod with float.", at: place) }
        if ["&", "|", "^"].contains(sign), type.element == .float {
            throw failure("'\(sign)' needs integers.", at: place)
        }
        // A number next to a vector may stay a number.
        func side(_ e: Expression) throws -> String {
            if case .scalar = e.type { return try convert(e, to: .scalar(type.element!), at: place) }
            return e.text
        }
        return Expression(text: "(\(try side(a)) \(sign) \(try side(b)))", type: type, isLiteral: isLiteral)
    }

    // MARK: Reading

    private static let order: [[String]] = [
        ["||"], ["&&"], ["|"], ["^"], ["&"], ["==", "!="], ["<", ">", "<=", ">="], ["<<", ">>"], ["+", "-"],
        ["*", "/", "%"],
    ]

    mutating func expression() throws -> Expression {
        let place = token
        let test = try binary(0)
        guard takes("?") else { return test }
        let yes = try expression()
        try expect(":")
        let no = try expression()
        let type = yes.type == no.type ? yes.type : try common(yes.type, no.type, at: place)
        guard type.element != nil, type.isVector || type.isScalar else {
            throw failure("'?' is only supported for numbers and vectors.", at: place)
        }
        let texts = (try convert(no, to: type, at: place), try convert(yes, to: type, at: place))
        // Of two plain numbers, WGSL would not know the type.
        return Expression(
            text:
                "select(\(type.name)(\(texts.0)), \(type.name)(\(texts.1)), \(try convert(test, to: .bool, at: place)))",
            type: type)
    }
    private mutating func binary(_ level: Int) throws -> Expression {
        guard level < Self.order.count else { return try unary() }
        var left = try binary(level + 1)
        while token.kind == .sign, Self.order[level].contains(token.text) {
            let sign = take()
            left = try combine(left, sign.text, try binary(level + 1), at: sign)
        }
        return left
    }

    mutating func unary() throws -> Expression {
        let place = token
        if takes("+") { return try unary() }
        if takes("-") {
            let e = try unary()
            guard let s = e.type.element else { throw failure("'-' needs numbers.", at: place) }
            if s == .uint || s == .bool {
                return Expression(text: "(-\(e.type.with(.int).name)(\(e.text)))", type: e.type.with(.int))
            }
            return Expression(text: "(-\(e.text))", type: e.type, isLiteral: e.isLiteral)
        }
        if takes("!") {
            return Expression(text: "(!\(try convert(unary(), to: .bool, at: place)))", type: .bool)
        }
        if takes("~") {
            let e = try unary()
            return Expression(text: "(~\(e.text))", type: e.type, isLiteral: e.isLiteral)
        }
        if token.text == "(", type(named: ahead(1)) != nil, ahead(2) == ")" {
            take()
            let type = try type()
            take()
            return try make(type, [try unary()], at: place)
        }
        return try postfix(primary())
    }

    private mutating func postfix(_ start: Expression) throws -> Expression {
        var e = start
        while true {
            let place = token
            if takes("[") {
                let index = try convert(expression(), to: .int, at: place)
                try expect("]")
                let type: ShaderType
                switch e.type {
                case .array(let t, _), .list(let t): type = t
                case .vector(let s, _): type = .scalar(s)
                case .matrix(_, let r): type = .vector(.float, r)
                default: throw failure("\(e.type.metalName) has no elements.", at: place)
                }
                e = unpacked(Expression(text: "\(e.text)[\(index)]", type: type, isPlace: e.isPlace))
            } else if takes("->") {
                guard case .list(let type) = e.type else { throw failure("'->' needs a pointer.", at: place) }
                e = try member(of: Expression(text: e.text + "[0]", type: type))
            } else if takes(".") {
                e = try member(of: e)
            } else {
                return e
            }
        }
    }
    private mutating func member(of e: Expression) throws -> Expression {
        let place = token
        let name = try name()
        switch e.type {
        case .structure(let structure):
            guard let m = structures[structure]?.first(where: { $0.name == name }) else { break }
            return unpacked(Expression(text: "\(e.text).\(name)_", type: m.type, isPlace: e.isPlace))
        case .vector(let s, let n):
            let sets = ["xyzw", "rgba"].map { $0.prefix(n) }
            guard name.count <= 4, sets.contains(where: { set in name.allSatisfy(set.contains) }) else { break }
            return Expression(
                text: "\(e.text).\(name)", type: name.count == 1 ? .scalar(s) : .vector(s, name.count),
                isPlace: e.isPlace && Set(name).count == name.count, swizzle: (e.text, e.type, name))
        case .layer where name == "sample":
            let place = try arguments()
            guard place.count == 1 else { break }
            let text = try convert(place[0], to: .vector(.float, 2), at: token)
            return Expression(text: "layerSample(\(text))", type: .vector(.float, 4), isCall: true)
        default: break
        }
        throw failure("\(e.type.metalName) has no member \(name).", at: place)
    }
    private func unpacked(_ e: Expression) -> Expression {
        guard case .packed(let n) = e.type else { return e }
        let type = ShaderType.vector(.float, n)
        let parts = (0..<n).map { "\(e.text)[\($0)]" }.joined(separator: ", ")
        return Expression(text: "\(type.name)(\(parts))", type: type)
    }

    private mutating func primary() throws -> Expression {
        let place = token
        if takes("(") {
            var e = try expression()
            try expect(")")
            e.text = "(\(e.text))"
            return e
        }
        if token.kind == .number { return number(take().text) }
        if token.text == "metal" || token.text == "simd", ahead(1) == "::" { _ = skipQualifiers() }
        guard token.kind == .name else { throw failure("Expected a value and found '\(token.text)'.") }
        let name = take().text
        if name == "true" || name == "false" { return Expression(text: name, type: .bool) }
        for scope in scopes.reversed() {
            if let s = scope[name] { return Expression(text: s.text, type: s.type, isPlace: !s.isConstant) }
        }
        if let value = ["M_PI_F": "3.14159265", "M_PI_2_F": "1.57079633"][name] {
            return Expression(text: value + "f", type: .float)
        }
        if name == "as_type" || name == "static_cast" {
            try expect("<")
            let type = try type()
            try expect(">")
            let values = try arguments()
            guard let first = values.first else { throw failure("A value is missing.", at: place) }
            if name == "static_cast" { return try make(type, values, at: place) }
            return Expression(text: "bitcast<\(type.name)>(\(first.text))", type: type)
        }
        if let type = type(named: name) { return try make(type, arguments(), at: place) }
        guard token.text == "(" else { throw failure("\(name) is not known.", at: place) }
        return try call(name, arguments(), at: place)
    }
    private func number(_ text: String) -> Expression {
        var digits = text.lowercased()
        if digits.hasPrefix("0x") {
            return Expression(text: digits, type: digits.hasSuffix("u") ? .uint : .int, isLiteral: true)
        }
        if digits.hasSuffix("u") { return Expression(text: digits, type: .uint) }
        let isFloat = digits.contains { ".efh".contains($0) }
        digits = digits.filter { !"fh".contains($0) }
        if isFloat, digits.hasSuffix(".") { digits += "0" }
        if isFloat, !digits.contains("."), !digits.contains("e") { digits += ".0" }
        return Expression(text: digits, type: isFloat ? .float : .int, isLiteral: true)
    }
    private mutating func arguments() throws -> [Expression] {
        try expect("(")
        var list: [Expression] = []
        while !takes(")") {
            if !list.isEmpty { try expect(",") }
            list.append(try expression())
        }
        return list
    }

    // MARK: Calls

    /// `float3(…)` and the like.
    private func make(_ type: ShaderType, _ values: [Expression], at place: ShaderToken) throws -> Expression {
        if type.isScalar, values.count == 1, values[0].type.isScalar, values[0].type != type, !values[0].isLiteral {
            return Expression(text: try convert(values[0], to: type, at: place), type: type)
        }
        let texts: [String]
        switch type {
        case .scalar(let to), .vector(let to, _):
            texts = try values.map { v in
                if case .vector(let from, let n) = v.type {
                    return from == to ? v.text : "\(ShaderType.vector(to, n).name)(\(v.text))"
                }
                return try convert(v, to: .scalar(to), at: place)
            }
        case .matrix:
            // One number fills the diagonal in Metal, which WGSL cannot do.
            if values.count == 1, values[0].type.isScalar, case .matrix(let c, let r) = type {
                let x = try convert(values[0], to: .float, at: place)
                texts = (0..<(c * r)).map { $0 / r == $0 % r ? x : "0" }
            } else {
                texts = try values.map { $0.type.isScalar ? try convert($0, to: .float, at: place) : $0.text }
            }
        default: throw failure("\(type.metalName) cannot be made like this.", at: place)
        }
        return Expression(text: "\(type.name)(\(texts.joined(separator: ", ")))", type: type)
    }

    /// Functions of Metal and what WGSL calls them.
    private static let sameName: Set<String> = [
        "sin", "cos", "tan", "asin", "acos", "atan", "atan2", "sinh", "cosh", "tanh", "exp", "exp2", "log", "log2",
        "sqrt", "pow", "floor", "ceil", "trunc", "round", "fract", "saturate", "mix", "step", "smoothstep", "fma",
        "normalize", "reflect", "cross", "length", "distance", "dot", "fwidth", "abs", "min", "max", "clamp", "sign",
    ]
    private static let renamed = [
        "fabs": "abs", "fmin": "min", "fmax": "max", "rsqrt": "inverseSqrt", "powr": "pow", "rint": "round",
        "dfdx": "dpdx", "dfdy": "dpdy",
    ]
    /// These also work on integers.
    private static let forAll: Set<String> = ["abs", "min", "max", "clamp"]
    private static let toNumber: Set<String> = ["length", "distance", "dot"]

    private func call(_ name: String, _ values: [Expression], at place: ShaderToken) throws -> Expression {
        if let helper = helpers[name] {
            guard helper.parameters.count == values.count else {
                throw failure("\(name) takes \(helper.parameters.count) values.", at: place)
            }
            let texts = try zip(helper.parameters, values).map { parameter, value in
                guard parameter.isReference else { return try convert(value, to: parameter.type, at: place) }
                guard value.isPlace, value.swizzle == nil, value.type == parameter.type else {
                    throw failure("\(name) needs a variable of type \(parameter.type.metalName) here.", at: place)
                }
                return "&" + value.text
            }
            return Expression(text: "\(name)_(\(texts.joined(separator: ", ")))", type: helper.result, isCall: true)
        }
        func result(_ function: String, _ type: ShaderType, _ texts: [String]? = nil) -> Expression {
            Expression(
                text: "\(function)(\((texts ?? values.map(\.text)).joined(separator: ", ")))", type: type, isCall: true)
        }
        /// All values as one type, with numbers spread over vectors.
        func same(_ values: ArraySlice<Expression>, isFloat: Bool) throws -> (ShaderType, [String]) {
            guard var type = values.first?.type, type.isScalar || type.isVector else {
                throw failure("\(name) needs numbers or vectors.", at: place)
            }
            for v in values.dropFirst() { type = try common(type, v.type, at: place) }
            if type.isScalar, isFloat { type = .float }
            return (type, try values.map { try convert($0, to: type, at: place) })
        }
        let function = Self.renamed[name] ?? name
        if Self.sameName.contains(function) || Self.renamed[name] != nil {
            let (type, texts) = try same(values[...], isFloat: !Self.forAll.contains(function))
            return result(function, Self.toNumber.contains(function) ? .scalar(type.element!) : type, texts)
        }
        switch (name, values.count) {
        case ("fmod", 2):
            let (type, texts) = try same(values[...], isFloat: true)
            return Expression(text: "(\(texts[0]) % \(texts[1]))", type: type)
        case ("refract", 3):
            let (type, texts) = try same(values.prefix(2), isFloat: true)
            return result(name, type, texts + [try convert(values[2], to: .float, at: place)])
        case ("select", 3):
            let (type, texts) = try same(values.prefix(2), isFloat: false)
            return result(name, type, texts + [values[2].text])
        case ("any", 1), ("all", 1): return result(name, .bool)
        case ("determinant", 1): return result(name, .float)
        case ("transpose", 1):
            if case .matrix(let c, let r) = values[0].type { return result(name, .matrix(r, c)) }
        default: break
        }
        throw failure("The function \(name) is not known, or not supported yet.", at: place)
    }
}

extension ShaderType {
    var isScalar: Bool { if case .scalar = self { true } else { false } }
    var isVector: Bool { if case .vector = self { true } else { false } }
}
