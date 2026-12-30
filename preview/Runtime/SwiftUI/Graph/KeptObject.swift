@_spi(Reflection) import Swift

/// A property that is behind a wrapper, such as `@Published`.
protocol WrapsKept {
    var inside: Any { get }
    /// Puts a value back that was written down.
    func takeKept(_ text: String)
}

/// The properties of an object, such as an `@Observable` model, as they were when the app made it.
///
/// Only those that people changed go to the next build, so a new initial value in the code shows at once.
struct KeptObject {
    private let start: [String: Any]
    init(_ object: AnyObject) { start = Self.properties(of: object) }

    /// Objects inside are left out: they start again, and holding on to them would keep them alive.
    private static func properties(of object: AnyObject) -> [String: Any] {
        var all: [String: Any] = [:]
        var mirror: Mirror? = Mirror(reflecting: object)
        while let level = mirror {
            for (name, value) in level.children {
                // What a lazy property holds follows from the code.
                guard let name, !name.hasPrefix("$") else { continue }
                let value = (value as? any WrapsKept)?.inside ?? value
                if !isObject(type(of: value)) { all[name] = value }
            }
            mirror = level.superclassMirror
        }
        return all
    }
    private static func isObject(_ type: Any.Type) -> Bool {
        if let type = type as? any OptionalType.Type { return isObject(type.inside) }
        return type is AnyClass
    }

    /// What differs in the object that is there now, which can be another one.
    func kept(_ object: AnyObject) -> String? {
        let now = Self.properties(of: object)
        let changed = start.compactMapValues(KeptValue.text).reduce(into: [String: String]()) { all, old in
            guard let value = now[old.key], let text = KeptValue.text(value), text != old.value else { return }
            all[old.key] = text
        }
        return changed.isEmpty ? nil : KeptValue.text(changed)
    }
    /// The names of properties that have changed and cannot be written down.
    func lost(_ object: AnyObject) -> [String] {
        Self.properties(of: object).filter { name, value in
            guard KeptValue.text(value) == nil, let old = start[name] else { return false }
            return "\(old)" != "\(value)"
        }
        .keys.sorted().map { $0.hasPrefix("_") ? String($0.dropFirst()) : $0 }
    }

    func put(_ text: String, in object: AnyObject) {
        guard let texts = KeptValue.value(text, as: [String: String].self) else { return }
        let memory = Unmanaged.passUnretained(object).toOpaque()
        _ = _forEachField(of: type(of: object), options: .classType) { name, offset, type, _ in
            let name = String(cString: name)
            guard start[name] != nil, let text = texts[name] else { return true }
            func put<F>(_ type: F.Type) {
                let place = memory.advanced(by: offset).assumingMemoryBound(to: type)
                if type is any WrapsKept.Type {
                    (place.pointee as? any WrapsKept)?.takeKept(text)
                } else if let value = KeptValue.value(text, as: type) {
                    place.pointee = value
                }
            }
            _openExistential(type, do: put)
            return true
        }
    }
}

private protocol OptionalType { static var inside: Any.Type { get } }
extension Optional: OptionalType { static var inside: Any.Type { Wrapped.self } }
