/// The types of the Metal shading language that have a counterpart in WebGPU's.
indirect enum ShaderType: Equatable {
    enum Scalar: Int { case bool, int, uint, float }
    case void
    case scalar(Scalar)
    case vector(Scalar, Int)
    /// Columns and rows of floats.
    case matrix(Int, Int)
    /// Floats without space between them. They can only be read.
    case packed(Int)
    case array(ShaderType, Int)
    /// A buffer of any length.
    case list(ShaderType)
    case structure(String)
    /// The picture of a view, as SwiftUI hands it to an effect.
    case layer

    static let float = scalar(.float), int = scalar(.int), uint = scalar(.uint), bool = scalar(.bool)

    init?(_ name: String) {
        let scalars: [(String, Scalar)] = [
            ("float", .float), ("half", .float), ("int", .int), ("short", .int), ("uint", .uint), ("ushort", .uint),
            ("bool", .bool),
        ]
        if name == "void" {
            self = .void
            return
        }
        if let n = name.wholeMatch(of: /packed_float([234])/)?.1 {
            self = .packed(Int(n)!)
            return
        }
        for (word, scalar) in scalars where name.hasPrefix(word) {
            let rest = Array(name.dropFirst(word.count))
            func size(_ i: Int) -> Int? { rest[i].wholeNumberValue.flatMap { 2...4 ~= $0 ? $0 : nil } }
            if rest.isEmpty {
                self = .scalar(scalar)
                return
            } else if rest.count == 1, let n = size(0) {
                self = .vector(scalar, n)
                return
            } else if scalar == .float, rest.count == 3, rest[1] == "x", let c = size(0), let r = size(2) {
                self = .matrix(c, r)
                return
            }
        }
        return nil
    }

    /// The scalar it is made of.
    var element: Scalar? {
        switch self {
        case .scalar(let s), .vector(let s, _): s
        case .matrix, .packed: .float
        default: nil
        }
    }
    func with(_ element: Scalar) -> ShaderType {
        if case .vector(_, let n) = self { .vector(element, n) } else { .scalar(element) }
    }

    /// Its name in WGSL.
    var name: String {
        switch self {
        case .void: "void"
        case .scalar(let s): ["bool", "i32", "u32", "f32"][s.rawValue]
        case .vector(let s, let n): "vec\(n)<\(ShaderType.scalar(s).name)>"
        case .matrix(let c, let r): "mat\(c)x\(r)<f32>"
        case .packed(let n): "array<f32, \(n)>"
        case .array(let t, let n): "array<\(t.name), \(n)>"
        case .list(let t): "array<\(t.name)>"
        case .structure(let name): name + "_"
        case .layer: "u32"
        }
    }
    /// Its name in Metal, for messages.
    var metalName: String {
        switch self {
        case .void: "void"
        case .scalar(let s): ["bool", "int", "uint", "float"][s.rawValue]
        case .vector(let s, let n): ShaderType.scalar(s).metalName + "\(n)"
        case .matrix(let c, let r): "float\(c)x\(r)"
        case .packed(let n): "packed_float\(n)"
        case .array(let t, let n): "\(t.metalName)[\(n)]"
        case .list(let t): t.metalName + "*"
        case .structure(let name): name
        case .layer: "SwiftUI::Layer"
        }
    }
}
