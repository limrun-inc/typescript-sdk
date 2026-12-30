/// A condition that objects meet or not. Foundation's class for the web cannot read the text format, so this takes its
/// place.
open class NSPredicate: NSObject {
    fileprivate let text: String, test: (Any?, [String: Any]) -> Bool

    init(_ text: String, _ test: @escaping (Any?, [String: Any]) -> Bool) { (self.text, self.test) = (text, test) }
    /// - Parameter arguments: Anything, because on the web a `String` is not a `CVarArg`.
    public convenience init(format: String, _ arguments: Any?...) {
        self.init(format: format, argumentArray: arguments.map { $0 as Any })
    }
    public convenience init(format: String, argumentArray: [Any]?) {
        var parser = PredicateParser(format, argumentArray ?? [])
        let read = parser.predicate()
        self.init(read.text, read.test)
    }
    public convenience init(value: Bool) { self.init(value ? "TRUEPREDICATE" : "FALSEPREDICATE") { _, _ in value } }
    public convenience init(block: @escaping (Any?, [String: Any]?) -> Bool) {
        self.init("BLOCKPREDICATE(\(UUID().uuidString))") { block($0, $1) }
    }
    public convenience init?<T>(_ predicate: Predicate<T>) {
        self.init("PREDICATE(\(UUID().uuidString))") { object, _ in
            (object as? T).flatMap { try? predicate.evaluate($0) } ?? false
        }
    }

    open var predicateFormat: String { text }
    open override var description: String { predicateFormat }
    open func evaluate(with object: Any?) -> Bool { test(object, [:]) }
    open func evaluate(with object: Any?, substitutionVariables values: [String: Any]?) -> Bool {
        test(object, values ?? [:])
    }
    open func withSubstitutionVariables(_ values: [String: Any]) -> Self {
        NSPredicate(text) { [test] object, more in test(object, values.merging(more) { $1 }) } as! Self
    }
    func holds(_ object: Any?, _ values: [String: Any]) -> Bool { test(object, values) }
    open override func isEqual(_ other: Any?) -> Bool { (other as? NSPredicate)?.predicateFormat == predicateFormat }
    open override var hash: Int { predicateFormat.hashValue }
}

open class NSCompoundPredicate: NSPredicate {
    public enum LogicalType: UInt, Sendable { case not, and, or }
    public let compoundPredicateType: LogicalType, subpredicates: [Any]

    public init(type: LogicalType, subpredicates all: [NSPredicate]) {
        (compoundPredicateType, subpredicates) = (type, all)
        func inner(_ part: NSPredicate) -> String {
            part is NSCompoundPredicate ? "(\(part.predicateFormat))" : part.predicateFormat
        }
        switch type {
        case .not: super.init("NOT " + (all.first.map(inner) ?? "")) { !(all.first?.holds($0, $1) ?? false) }
        case .and:
            super.init(all.isEmpty ? "TRUEPREDICATE" : all.map(inner).joined(separator: " AND ")) { object, values in
                all.allSatisfy { $0.holds(object, values) }
            }
        case .or:
            super.init(all.isEmpty ? "FALSEPREDICATE" : all.map(inner).joined(separator: " OR ")) { object, values in
                all.contains { $0.holds(object, values) }
            }
        }
    }
    public convenience init(andPredicateWithSubpredicates all: [NSPredicate]) {
        self.init(type: .and, subpredicates: all)
    }
    public convenience init(orPredicateWithSubpredicates all: [NSPredicate]) {
        self.init(type: .or, subpredicates: all)
    }
    public convenience init(notPredicateWithSubpredicate one: NSPredicate) {
        self.init(type: .not, subpredicates: [one])
    }
}

open class NSComparisonPredicate: NSPredicate {
    public enum Modifier: UInt, Sendable { case direct, all, any }
    public enum Operator: UInt, Sendable {
        case lessThan, lessThanOrEqualTo, greaterThan, greaterThanOrEqualTo, equalTo, notEqualTo, matches, like,
            beginsWith, endsWith, `in`, customSelector, contains = 99, between = 100
        fileprivate var text: String {
            switch self {
            case .lessThan: "<"
            case .lessThanOrEqualTo: "<="
            case .greaterThan: ">"
            case .greaterThanOrEqualTo: ">="
            case .equalTo: "=="
            case .notEqualTo: "!="
            case .matches: "MATCHES"
            case .like: "LIKE"
            case .beginsWith: "BEGINSWITH"
            case .endsWith: "ENDSWITH"
            case .in: "IN"
            case .contains: "CONTAINS"
            case .between: "BETWEEN"
            case .customSelector: "?"
            }
        }
    }
    public struct Options: OptionSet, Sendable {
        public let rawValue: UInt
        public init(rawValue: UInt) { self.rawValue = rawValue }
        public static let caseInsensitive = Self(rawValue: 1), diacriticInsensitive = Self(rawValue: 2),
            normalized = Self(rawValue: 4)
        fileprivate var text: String {
            let marks = (contains(.caseInsensitive) ? "c" : "") + (contains(.diacriticInsensitive) ? "d" : "")
            return marks.isEmpty ? "" : "[\(marks)]"
        }
        fileprivate func fold(_ text: String) -> String {
            var how: String.CompareOptions = []
            if contains(.caseInsensitive) { how.insert(.caseInsensitive) }
            if contains(.diacriticInsensitive) { how.insert(.diacriticInsensitive) }
            return how.isEmpty ? text : text.folding(options: how, locale: nil)
        }
    }
    public let leftExpression: NSExpression, rightExpression: NSExpression
    public let comparisonPredicateModifier: Modifier, predicateOperatorType: Operator, options: Options

    public init(
        leftExpression left: NSExpression, rightExpression right: NSExpression, modifier: Modifier, type: Operator,
        options: Options = []
    ) {
        (leftExpression, rightExpression) = (left, right)
        (comparisonPredicateModifier, predicateOperatorType, self.options) = (modifier, type, options)
        let start = ["", "ALL ", "ANY "][Int(modifier.rawValue)]
        super.init("\(start)\(left) \(type.text)\(options.text) \(right)") { object, values in
            let (a, b) = (left.value(object, values), right.value(object, values))
            func holds(_ a: Any?) -> Bool { Self.compare(a, type, b, options) }
            let all = { a.flatMap(NamedValue.members) ?? [] }
            switch modifier {
            case .direct: return holds(a)
            case .all: return all().allSatisfy(holds)
            case .any: return all().contains(where: holds)
            }
        }
    }

    private static func compare(_ a: Any?, _ type: Operator, _ b: Any?, _ options: Options) -> Bool {
        func fold(_ value: Any?) -> Any? { (value as? String).map(options.fold) ?? value }
        let (a, b) = (fold(a), fold(b))
        let texts = (a as? String).flatMap { a in (b as? String).map { (a, $0) } }
        /// Nothing is neither more nor less than something.
        func order(_ wanted: ComparisonResult...) -> Bool {
            guard a != nil, b != nil, let order = NamedValue.order(a, b) else { return false }
            return wanted.contains(order)
        }
        switch type {
        case .equalTo: return NamedValue.isSame(a, b)
        case .notEqualTo: return !NamedValue.isSame(a, b)
        case .lessThan: return order(.orderedAscending)
        case .lessThanOrEqualTo: return order(.orderedAscending, .orderedSame)
        case .greaterThan: return order(.orderedDescending)
        case .greaterThanOrEqualTo: return order(.orderedDescending, .orderedSame)
        case .beginsWith: return texts.map { $0.hasPrefix($1) } ?? false
        case .endsWith: return texts.map { $0.hasSuffix($1) } ?? false
        case .matches: return texts.map(matches) ?? false
        case .like:
            return texts.map { text, like in
                let pattern = NSRegularExpression.escapedPattern(for: like)
                    .replacingOccurrences(of: "\\*", with: ".*").replacingOccurrences(of: "\\?", with: ".")
                return matches(text, "(?s)" + pattern)
            } ?? false
        case .contains:
            if let texts { return texts.0.contains(texts.1) }
            return a.flatMap(NamedValue.members)?.contains { NamedValue.isSame(fold($0), b) } ?? false
        case .in:
            if let texts { return texts.1.contains(texts.0) }
            return b.flatMap(NamedValue.members)?.contains { NamedValue.isSame(a, fold($0)) } ?? false
        case .between:
            guard let a, let ends = b.flatMap(NamedValue.members), ends.count == 2 else { return false }
            return compare(a, .greaterThanOrEqualTo, ends[0], []) && compare(a, .lessThanOrEqualTo, ends[1], [])
        case .customSelector: return false
        }
    }
    private static func matches(_ text: String, _ pattern: String) -> Bool {
        text.range(of: "^(?:\(pattern))$", options: .regularExpression) != nil
    }
}

extension NSArray {
    public func filtered(using predicate: NSPredicate) -> [Any] { filter { predicate.evaluate(with: $0) } }
}
extension NSSet {
    public func filtered(using predicate: NSPredicate) -> Set<AnyHashable> {
        Set(allObjects.filter { predicate.evaluate(with: $0) }.compactMap { $0 as? AnyHashable })
    }
}
