/// Turns shaders in Metal's language into WGSL, the language of WebGPU. It reads the code once, from top to bottom,
/// and writes as it goes: like C, Metal wants names declared before they are used.
///
/// Docs/Metal.md lists what it knows. Everything else is an error that points at the code.
struct ShaderTranslator {
    /// A shader the app can ask for by name.
    struct Function: Equatable {
        var name: String, isFragment = false
        /// The numbers of the buffers it reads.
        var buffers: [Int] = []
        /// What a `[[ stitchable ]]` function takes, as WGSL calls it. Nil for other shaders.
        var parameters: [String]?
    }
    struct Member { var name: String, type: ShaderType, attribute: String? }
    struct Symbol {
        /// How to write it in WGSL.
        var text: String, type: ShaderType
        var isConstant = false
    }
    struct Helper { var result: ShaderType, parameters: [(type: ShaderType, isReference: Bool)] }

    private(set) var functions: [Function] = []
    private var output = ""
    private let tokens: [ShaderToken]
    private var at = 0
    var structures: [String: [Member]] = [:]
    var helpers: [String: Helper] = [:]
    var scopes: [[String: Symbol]] = [[:]]
    /// What the function that is being read returns.
    var result = ShaderType.void

    static func translate(_ code: String) throws -> (code: String, functions: [Function]) {
        var translator = ShaderTranslator(tokens: try ShaderTokenizer.tokens(of: code))
        while translator.token.kind != .end { try translator.declaration() }
        return (translator.output, translator.functions)
    }
    private init(tokens: [ShaderToken]) { self.tokens = tokens }

    // MARK: Reading tokens

    var token: ShaderToken { tokens[at] }
    func ahead(_ n: Int) -> String { at + n < tokens.count ? tokens[at + n].text : "" }
    func failure(_ message: String, at place: ShaderToken? = nil) -> ShaderFailure {
        ShaderFailure(line: (place ?? token).line, column: (place ?? token).column, message: message)
    }
    @discardableResult mutating func take() -> ShaderToken {
        defer { if at < tokens.count - 1 { at += 1 } }
        return token
    }
    mutating func takes(_ text: String) -> Bool {
        guard token.text == text, token.kind != .end else { return false }
        take()
        return true
    }
    mutating func expect(_ text: String) throws {
        if !takes(text) {
            throw failure("Expected '\(text)'" + (token.kind == .end ? "." : " and found '\(token.text)'."))
        }
    }
    mutating func name() throws -> String {
        guard token.kind == .name else { throw failure("Expected a name and found '\(token.text)'.") }
        return take().text
    }

    // MARK: Types

    /// Words that say where something is stored or how it is compiled, which WGSL has no use for.
    private static let qualifiers: Set<String> = [
        "const", "constexpr", "constant", "device", "thread", "static", "inline", "volatile", "struct",
    ]
    mutating func skipQualifiers() -> Set<String> {
        var found = Set<String>()
        while Self.qualifiers.contains(token.text) { found.insert(take().text) }
        while ["metal", "simd", "SwiftUI"].contains(token.text), ahead(1) == "::" {
            take()
            take()
        }
        return found
    }
    func type(named name: String) -> ShaderType? {
        if name == "Layer", structures[name] == nil { return .layer }
        return structures[name] != nil ? .structure(name) : ShaderType(name)
    }
    var startsType: Bool {
        Self.qualifiers.contains(token.text) || token.text == "auto"
            || token.kind == .name && type(named: token.text) != nil && ahead(1) != "("
    }
    mutating func type() throws -> ShaderType {
        let place = token
        let name = try name()
        if let type = type(named: name) { return type }
        if name.hasPrefix("texture") || name.hasPrefix("depth") || name == "sampler" {
            throw failure("Textures are not supported yet.", at: place)
        }
        throw failure("The type \(name) is not known, or not supported yet.", at: place)
    }
    /// The lengths after a name, as in `points[4]`. An empty one gives -1.
    mutating func lengths(_ type: ShaderType) throws -> ShaderType {
        guard takes("[") else { return type }
        var length = -1
        if token.text != "]" {
            guard let n = Int(token.text) else { throw failure("The length of an array must be a number.") }
            length = n
            take()
        }
        try expect("]")
        return .array(try lengths(type), length)
    }
    /// `[[name]]` or `[[name(number)]]`.
    mutating func attribute() throws -> (name: String, number: Int?)? {
        guard takes("[[") else { return nil }
        let attribute = try name()
        var number: Int?
        if takes("(") {
            number = Int(take().text)
            try expect(")")
        }
        try expect("]]")
        return (attribute, number)
    }

    // MARK: Declarations

    private mutating func declaration() throws {
        if takes(";") { return }
        if takes("using") {
            while !takes(";"), token.kind != .end { take() }
            return
        }
        if token.text == "struct", ahead(2) == "{" { return try structure() }
        for word in ["template", "enum", "typedef", "namespace", "kernel", "class"] where token.text == word {
            throw failure("'\(word)' is not supported yet.")
        }
        if token.text == "vertex" || token.text == "fragment" {
            return try entry(isFragment: take().text == "fragment")
        }
        let mark = token
        let attribute = try attribute()
        if let attribute, attribute.name != "stitchable" {
            throw failure("[[\(attribute.name)]] is not supported yet.", at: mark)
        }
        _ = skipQualifiers()
        let type = try type()
        let place = token
        let name = try name()
        if token.text == "(" {
            try helper(name, type, at: place)
            if attribute != nil {
                functions.append(Function(name: name, parameters: helpers[name]!.parameters.map(\.type.name)))
            }
            return
        }
        output += "const " + (try variable(name, type, isConstant: true)) + ";\n"
        try expect(";")
    }

    private mutating func structure() throws {
        take()
        let name = try name()
        try expect("{")
        var members: [Member] = []
        while !takes("}") {
            _ = skipQualifiers()
            let type = try type()
            repeat {
                let place = token
                let member = try self.name()
                let whole = try lengths(type)
                var wgsl: String?
                if let (attribute, number) = try attribute() {
                    switch attribute {
                    case "position": wgsl = "@builtin(position)"
                    case "color": wgsl = "@location(\(number ?? 0))"
                    case "flat": wgsl = "@interpolate(flat)"
                    case "user": wgsl = nil
                    default: throw failure("[[\(attribute)]] is not supported yet.", at: place)
                    }
                }
                members.append(Member(name: member, type: whole, attribute: wgsl))
            } while takes(",")
            try expect(";")
        }
        try expect(";")
        structures[name] = members
        // Only what goes from one shader to the next has places. A struct with a position does.
        let travels = members.contains { $0.attribute != nil }
        var place = 0
        output += "struct \(name)_ {\n"
        for m in members {
            var prefix = m.attribute ?? ""
            if travels, !prefix.contains("builtin"), !prefix.contains("location") {
                let isWhole = m.type.element == .int || m.type.element == .uint
                if isWhole, prefix.isEmpty { prefix = "@interpolate(flat)" }
                prefix += " @location(\(place))"
                place += 1
            } else if !travels, case .vector(_, 3) = m.type {
                // Metal gives these the size of four numbers, and WGSL that of three.
                prefix = "@size(16)"
            }
            output += "  \(prefix) \(m.name)_: \(m.type.name),\n"
        }
        output += "}\n"
    }

    private mutating func helper(_ name: String, _ type: ShaderType, at place: ShaderToken) throws {
        try expect("(")
        var parameters: [(type: ShaderType, isReference: Bool)] = []
        var (list, copies): ([String], [String]) = ([], [])
        scopes.append([:])
        defer { scopes.removeLast() }
        while !takes(")") {
            if !parameters.isEmpty { try expect(",") }
            let words = skipQualifiers()
            if takes("void") { continue }
            var type = try self.type()
            if token.text == "*" { throw failure("Pointers are only supported as buffers of a shader.") }
            let isReference = takes("&") && !words.contains("constant") && !words.contains("const")
            let place = token
            // A prototype may leave out the names.
            let parameter = token.kind == .name ? take().text : "unnamed\(parameters.count)"
            type = try lengths(type)
            if type == .void { throw failure("A parameter cannot be void.", at: place) }
            parameters.append((type, isReference))
            if isReference {
                list.append("\(parameter)_: ptr<function, \(type.name)>")
                scopes[scopes.count - 1][parameter] = Symbol(text: "(*\(parameter)_)", type: type)
            } else {
                // Metal can change parameters and WGSL cannot.
                list.append("\(parameter)_in: \(type.name)")
                copies.append("  var \(parameter)_ = \(parameter)_in;\n")
                scopes[scopes.count - 1][parameter] = Symbol(text: parameter + "_", type: type)
            }
        }
        if takes(";") {
            helpers[name] = Helper(result: type, parameters: parameters)
            return
        }
        if let known = helpers[name], known.parameters.map(\.type) != parameters.map(\.type) {
            throw failure("Two functions named \(name) are not supported yet.", at: place)
        }
        helpers[name] = Helper(result: type, parameters: parameters)
        result = type
        output += "fn \(name)_(\(list.joined(separator: ", ")))" + (type == .void ? "" : " -> \(type.name)") + " {\n"
        output += copies.joined() + (try block()) + "}\n"
    }

    private mutating func entry(isFragment: Bool) throws {
        _ = skipQualifiers()
        let resultPlace = token
        let type = try type()
        let name = try name()
        var function = Function(name: name, isFragment: isFragment, buffers: [])
        var (list, copies, globals) = ([String](), "", "")
        try expect("(")
        scopes.append([:])
        defer { scopes.removeLast() }
        while !takes(")") {
            if !scopes[scopes.count - 1].isEmpty { try expect(",") }
            _ = skipQualifiers()
            let place = token
            var type = try self.type()
            let isPointer = takes("*")
            let isReference = !isPointer && takes("&")
            let parameter = try self.name()
            guard let (attribute, number) = try attribute() else {
                throw failure("The parameter \(parameter) needs an attribute such as [[buffer(0)]].", at: place)
            }
            var text = parameter + "_"
            let builtins = [
                "vertex_id": "vertex_index", "instance_id": "instance_index", "front_facing": "front_facing",
                "position": "position",
            ]
            if attribute == "buffer" {
                guard isPointer || isReference, let number else {
                    throw failure("A buffer must be a pointer or a reference, and have a number.", at: place)
                }
                try checkBuffer(type, at: place)
                if isPointer { type = .list(type) }
                text = "\(name)_\(parameter)_"
                globals +=
                    "@group(\(isFragment ? 1 : 0)) @binding(\(number)) var<storage, read> \(text): \(type.name);\n"
                function.buffers.append(number)
            } else if attribute == "stage_in" {
                guard isFragment else {
                    throw failure(
                        "Vertex descriptors are not supported yet. Read the buffer by [[vertex_id]].", at: place)
                }
                list.append("\(text)in: \(type.name)")
                copies += "  var \(text) = \(text)in;\n"
            } else if let builtin = builtins[attribute] {
                list.append("@builtin(\(builtin)) \(text)in: \(type.name)")
                copies += "  var \(text) = \(text)in;\n"
            } else {
                throw failure("[[\(attribute)]] is not supported yet.", at: place)
            }
            scopes[scopes.count - 1][parameter] = Symbol(text: text, type: type, isConstant: attribute == "buffer")
        }
        function.buffers.sort()
        functions.append(function)
        result = type
        var returns = ""
        switch type {
        case .structure(let name):
            if !isFragment, structures[name]?.contains(where: { $0.attribute == "@builtin(position)" }) != true {
                throw failure("\(name) needs a member with [[position]].", at: resultPlace)
            }
            returns = " -> \(type.name)"
        case .void: break
        default: returns = " -> \(isFragment ? "@location(0)" : "@builtin(position)") \(type.name)"
        }
        output += globals + (isFragment ? "@fragment" : "@vertex")
        output += " fn \(name)_(\(list.joined(separator: ", ")))\(returns) {\n\(copies)" + (try block()) + "}\n"
    }

    /// Makes sure that both languages keep a type the same way in memory.
    private func checkBuffer(_ type: ShaderType, at place: ShaderToken) throws {
        switch type {
        case .structure(let name):
            for m in structures[name] ?? [] {
                if m.attribute != nil { throw failure("A struct in a buffer cannot have attributes.", at: place) }
                try checkBuffer(m.type, at: place)
            }
        case .array(let t, _), .list(let t): try checkBuffer(t, at: place)
        default:
            if type.element == .bool { throw failure("bool is not supported in buffers yet. Use uint.", at: place) }
        }
    }
}
