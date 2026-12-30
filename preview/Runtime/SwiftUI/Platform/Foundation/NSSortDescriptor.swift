/// How to sort by one property. Foundation's class for the web only compares with a closure, so this takes its place.
open class NSSortDescriptor: NSObject {
    public let key: String?, ascending: Bool, selector: Selector?
    public let keyPath: AnyKeyPath?
    private let order: (Any, Any) -> ComparisonResult

    private init(
        _ key: String?, _ ascending: Bool, _ selector: Selector?, _ keyPath: AnyKeyPath?,
        _ order: @escaping (Any, Any) -> ComparisonResult
    ) {
        (self.key, self.ascending, self.selector, self.keyPath, self.order) = (key, ascending, selector, keyPath, order)
    }

    public convenience init(key: String?, ascending: Bool) { self.init(key: key, ascending: ascending, selector: nil) }
    public convenience init(key: String?, ascending: Bool, selector: Selector?) {
        self.init(key, ascending, selector, nil) { a, b in
            func value(_ object: Any) -> Any? { key.map { NamedValue.at($0, of: object) } ?? object }
            return Self.compare(value(a), value(b), selector)
        }
    }
    public convenience init(key: String?, ascending: Bool, comparator: @escaping Comparator) {
        self.init(key, ascending, nil, nil) { a, b in
            func value(_ object: Any) -> Any { key.map { NamedValue.at($0, of: object) as Any } ?? object }
            return comparator(value(a), value(b))
        }
    }
    public convenience init<Root, Value>(keyPath: KeyPath<Root, Value>, ascending: Bool) {
        self.init(nil, ascending, nil, keyPath) { a, b in
            Self.compare((a as? Root)?[keyPath: keyPath], (b as? Root)?[keyPath: keyPath], nil)
        }
    }
    public convenience init<Root, Value>(
        keyPath: KeyPath<Root, Value>, ascending: Bool, comparator: @escaping Comparator
    ) {
        self.init(nil, ascending, nil, keyPath) { a, b in
            comparator((a as? Root)?[keyPath: keyPath] as Any, (b as? Root)?[keyPath: keyPath] as Any)
        }
    }
    public convenience init<T>(_ descriptor: SortDescriptor<T>) {
        // The descriptor turns the result around by itself.
        let isForward = descriptor.order == .forward
        self.init(nil, isForward, nil, nil) { a, b in
            guard let a = a as? T, let b = b as? T else { return .orderedSame }
            return isForward ? descriptor.compare(a, b) : descriptor.compare(b, a)
        }
    }

    /// The comparisons of strings that apps ask for by the name of a method.
    private static func compare(_ a: Any?, _ b: Any?, _ selector: Selector?) -> ComparisonResult {
        if let selector, let a = NamedValue.plain(a) as? String, let b = NamedValue.plain(b) as? String {
            switch selector.description.prefix(while: { $0 != "(" && $0 != ":" }) {
            case "localizedStandardCompare": return a.localizedStandardCompare(b)
            case "localizedCaseInsensitiveCompare": return a.localizedCaseInsensitiveCompare(b)
            case "localizedCompare": return a.localizedCompare(b)
            case "caseInsensitiveCompare": return a.caseInsensitiveCompare(b)
            default: break
            }
        }
        return NamedValue.order(a, b) ?? .orderedSame
    }
    open func compare(_ a: Any, to b: Any) -> ComparisonResult { ascending ? order(a, b) : order(b, a) }
    open var reversedSortDescriptor: Any { NSSortDescriptor(key, !ascending, selector, keyPath, order) }

    /// Things that no descriptor tells apart stay in the order they were in.
    static func sort<T>(_ all: [T], by descriptors: [NSSortDescriptor]) -> [T] {
        if descriptors.isEmpty { return all }
        return all.enumerated().sorted { a, b in
            for descriptor in descriptors {
                let order = descriptor.compare(a.element, to: b.element)
                if order != .orderedSame { return order == .orderedAscending }
            }
            return a.offset < b.offset
        }.map(\.element)
    }
}
extension NSArray {
    public func sortedArray(using descriptors: [NSSortDescriptor]) -> [Any] {
        NSSortDescriptor.sort(map { $0 }, by: descriptors)
    }
}
extension NSSet {
    public func sortedArray(using descriptors: [NSSortDescriptor]) -> [Any] {
        NSSortDescriptor.sort(allObjects, by: descriptors)
    }
}

extension Bool { fileprivate var place: Int { self ? 1 : 0 } }
extension SortDescriptor where Compared: NSObject {
    /// False comes before true. Only objects can be sorted by a `Bool`.
    public init(_ keyPath: KeyPath<Compared, Bool>, order: SortOrder = .forward) {
        self.init(keyPath.appending(path: \.place), order: order)
    }
}
