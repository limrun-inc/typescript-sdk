@_spi(Reflection) import Swift

/// What a view's storage tells the next build of the app, so that an edit does not send people back to the start.
@MainActor protocol Keeps: AnyObject {
    /// The value as text, or nil if it is still what the code says or cannot be written down.
    var kept: String? { get }
    /// The type of a value that has changed and cannot be written down.
    var lost: String? { get }
}

extension Keeps { var lost: String? { nil } }

extension Ref: Keeps {
    var kept: String? { (v as? any Keeps)?.kept }
    var lost: String? { (v as? any Keeps)?.lost }
}

/// What the last build of the app left behind: a tree with the same places as the view graph.
///
/// The code may have changed in between. A value goes back only to the same place of a view with the same name, and
/// only once. When someone touches the app it is over, so that nothing jumps later.
final class Kept: Codable {
    private var view: String?
    private var values: [Int: String] = [:]
    private var kids: [String: Kept] = [:]
    /// The types of the values in `view` that could not be written down.
    private var lost: [String] = []
    nonisolated(unsafe) static var isOver = false

    @MainActor init(_ node: StateNode) {
        for (slot, storage) in node.slots { values[slot] = (storage as? any Keeps)?.kept }
        lost = node.slots.sorted { $0.key < $1.key }.compactMap { ($1 as? any Keeps)?.lost }
        if !values.isEmpty || !lost.isEmpty { view = node.typeName }
        for (key, kid) in node.kids {
            let found = Kept(kid)
            if !found.isEmpty { kids[kid.name ?? Self.name(key)] = found }
        }
    }
    private var isEmpty: Bool { values.isEmpty && kids.isEmpty && lost.isEmpty }

    /// Which views start again with which values, such as "[Item] in ContentView".
    var allLost: [String] {
        lost.map { "\($0) in \(view?.split(separator: ".").last ?? "a view")" } + kids.values.flatMap(\.allLost)
    }

    func kid(_ name: String) -> Kept? { Self.isOver ? nil : kids[name] }

    @MainActor func take(_ slot: Int, for node: StateNode) -> String? {
        guard !Self.isOver, view == node.typeName else { return nil }
        return values.removeValue(forKey: slot)
    }
    /// Leaves the value where it is, for what has to wait until it can use it.
    @MainActor func has(_ slot: Int, for node: StateNode) -> String? {
        Self.isOver || view != node.typeName ? nil : values[slot]
    }

    static func name(_ key: ChildKey) -> String {
        switch key {
        case .at(let index): "\(index)"
        case .id(let id): "#\(id.base)"
        }
    }
}

extension Session {
    /// The place in the app and what is in it, for the build that comes next.
    var kept: String? {
        struct Page: Encodable { let preview: Int?, root: Kept }
        return KeptValue.text(Page(preview: preview, root: Kept(root)))
    }
    /// Starts the view graph again, from what the last build left if it showed the same preview.
    func restart(from text: String?) {
        struct Page: Decodable { let preview: Int, root: Kept }
        root = StateNode()
        guard let text, let page = KeptValue.value(text, as: Page.self), page.preview == preview else { return }
        root.kept = page.root
        let lost = Set(page.root.allLost).sorted()
        if !lost.isEmpty {
            Host.warn("The build has reset what could not be written down: " + lost.joined(separator: ", "))
        }
    }
}

/// Writes values down as text and reads them back.
///
/// Structs that cannot do it themselves are taken apart into their fields.
enum KeptValue {
    static func text(_ value: Any) -> String? {
        if let value = value as? any Encodable {
            return (try? JSONEncoder().encode(value)).map { String(decoding: $0, as: UTF8.self) }
        }
        if let value = value as? any RawRepresentable { return text(value.rawValue) }
        if value is any CaseIterable { return text("\(value)") }
        if let value = value as? any Sectioned { return parts(value.sections).flatMap(text) }
        return fields(value).flatMap(text)
    }
    static func value<T>(_ text: String, as type: T.Type) -> T? {
        if let type = type as? any Decodable.Type {
            return (try? JSONDecoder().decode(type, from: Data(text.utf8))) as? T
        }
        if let type = type as? any RawRepresentable.Type { return raw(text, type) as? T }
        if let type = type as? any CaseIterable.Type, let name = value(text, as: String.self) {
            return named(name, type) as? T
        }
        if let type = type as? any Sectioned.Type {
            return value(text, as: [String].self).flatMap { type.init(sections: $0) } as? T
        }
        return value(text, as: [String: String].self).flatMap { structure($0, type) }
    }
    private static func raw<R: RawRepresentable>(_ text: String, _ type: R.Type) -> R? {
        value(text, as: R.RawValue.self).flatMap(R.init(rawValue:))
    }
    private static func named<C: CaseIterable>(_ name: String, _ type: C.Type) -> C? {
        C.allCases.first { "\($0)" == name }
    }
    private static func parts(_ values: [Any]) -> [String]? {
        let all = values.compactMap(text)
        return all.count == values.count ? all : nil
    }

    // MARK: Structs

    private static func fields(_ value: Any) -> [String: String]? {
        let mirror = Mirror(reflecting: value)
        guard mirror.displayStyle == .struct else { return nil }
        var all: [String: String] = [:]
        for (name, value) in mirror.children {
            guard let name, let text = text(value) else { return nil }
            all[name] = text
        }
        return all
    }
    /// Puts each field where it belongs in the memory of a new struct. That takes all of them, so a struct that has
    /// got another field in between is left alone.
    private static func structure<T>(_ texts: [String: String], _ type: T.Type) -> T? {
        // The number that the metadata of every struct begins with.
        guard unsafeBitCast(type, to: UnsafePointer<Int>.self).pointee == 0x200 else { return nil }
        var stores: [(UnsafeMutableRawPointer) -> Void] = []
        func read<F>(_ text: String, _ field: F.Type, at offset: Int) -> Bool {
            guard let value = value(text, as: field) else { return false }
            stores.append { $0.advanced(by: offset).initializeMemory(as: F.self, repeating: value, count: 1) }
            return true
        }
        var count = 0
        let isWhole = _forEachField(of: type) { name, offset, field, _ in
            count += 1
            guard let text = texts[String(cString: name)] else { return false }
            func open<F>(_ field: F.Type) -> Bool { read(text, field, at: offset) }
            return _openExistential(field, do: open)
        }
        guard isWhole, count == texts.count else { return nil }
        let memory = UnsafeMutablePointer<T>.allocate(capacity: 1)
        defer { memory.deallocate() }
        for store in stores { store(memory) }
        return memory.move()
    }
}

/// Holds other values, each of which is written down by itself.
private protocol Sectioned {
    var sections: [Any] { get }
    init?(sections: [String])
}
private func read<T>(_ texts: [String], as type: T.Type) -> [T]? {
    let all = texts.compactMap { KeptValue.value($0, as: type) }
    return all.count == texts.count ? all : nil
}
extension Array: Sectioned {
    fileprivate var sections: [Any] { self }
    fileprivate init?(sections: [String]) {
        guard let all = read(sections, as: Element.self) else { return nil }
        self = all
    }
}
extension Set: Sectioned {
    fileprivate var sections: [Any] { Array(self) }
    fileprivate init?(sections: [String]) {
        guard let all = read(sections, as: Element.self) else { return nil }
        self = Set(all)
    }
}
extension Optional: Sectioned {
    fileprivate var sections: [Any] { map { [$0] } ?? [] }
    fileprivate init?(sections: [String]) {
        guard let all = read(sections, as: Wrapped.self) else { return nil }
        self = all.first
    }
}
extension Dictionary: Sectioned {
    fileprivate var sections: [Any] { flatMap { [$0.key, $0.value] as [Any] } }
    fileprivate init?(sections: [String]) {
        guard let keys = read(stride(from: 0, to: sections.count, by: 2).map { sections[$0] }, as: Key.self),
            let values = read(stride(from: 1, to: sections.count, by: 2).map { sections[$0] }, as: Value.self),
            keys.count == values.count
        else { return nil }
        self = Dictionary(zip(keys, values)) { $1 }
    }
}
