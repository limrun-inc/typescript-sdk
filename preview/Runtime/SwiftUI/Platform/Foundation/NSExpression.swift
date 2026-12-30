/// One side of a comparison in a predicate. Foundation's class for the web is empty, so this takes its place.
open class NSExpression: NSObject {
    public enum ExpressionType: UInt, Sendable {
        case constantValue, evaluatedObject, variable, keyPath, function, unionSet, intersectSet, minusSet,
            subquery = 13, aggregate = 14, anyKey = 15, block = 19, conditional = 20
    }
    public let expressionType: ExpressionType
    private let text: String, compute: (Any?, [String: Any]) -> Any?
    private(set) public var keyPath = ""
    private(set) public var constantValue: Any?
    private(set) public var arguments: [NSExpression]?
    private(set) public var function = ""

    init(_ type: ExpressionType, _ text: String, _ compute: @escaping (Any?, [String: Any]) -> Any?) {
        (expressionType, self.text, self.compute) = (type, text, compute)
    }
    public convenience init(forConstantValue value: Any?) {
        self.init(.constantValue, NSExpression.written(value)) { _, _ in value }
        constantValue = value
    }
    public convenience init(forKeyPath path: String) {
        self.init(.keyPath, path) { object, _ in NamedValue.at(path, of: object) }
        keyPath = path
    }
    public convenience init<Root, Value>(forKeyPath path: KeyPath<Root, Value>) {
        self.init(.keyPath, "\(path)") { object, _ in (object as? Root)?[keyPath: path] }
    }
    public convenience init(forVariable name: String) {
        self.init(.variable, "$" + name) { _, values in values[name] }
    }
    public convenience init(forAggregate all: [Any]) {
        let parts = all.map { $0 as? NSExpression ?? NSExpression(forConstantValue: $0) }
        self.init(.aggregate, "{" + parts.map(\.description).joined(separator: ", ") + "}") { object, values in
            parts.map { $0.value(object, values) as Any }
        }
    }
    /// Functions such as `sum:`, `count:`, `max:` and the four of arithmetic.
    public convenience init(forFunction name: String, arguments: [Any]) {
        let parts = arguments.map { $0 as? NSExpression ?? NSExpression(forConstantValue: $0) }
        self.init(.function, name + "(" + parts.map(\.description).joined(separator: ", ") + ")") { object, values in
            NSExpression.call(name, parts.map { $0.value(object, values) })
        }
        (function, self.arguments) = (name, parts)
    }
    public convenience init(
        block: @escaping (Any?, [Any], NSMutableDictionary?) -> Any, arguments: [NSExpression]?
    ) {
        self.init(.block, "BLOCK") { object, values in
            block(object, (arguments ?? []).map { $0.value(object, values) as Any }, nil)
        }
    }
    public class func expressionForEvaluatedObject() -> NSExpression {
        NSExpression(.evaluatedObject, "SELF") { object, _ in object }
    }

    func value(_ object: Any?, _ values: [String: Any]) -> Any? { NamedValue.plain(compute(object, values)) }
    open func expressionValue(with object: Any?, context: NSMutableDictionary?) -> Any? { value(object, [:]) }
    open override var description: String { text }

    private static func call(_ name: String, _ given: [Any?]) -> Any? {
        let numbers = given.map { ($0 as? NSNumber)?.doubleValue }
        func two(_ body: (Double, Double) -> Double) -> Double? {
            guard numbers.count == 2, let a = numbers[0], let b = numbers[1] else { return nil }
            return body(a, b)
        }
        switch name {
        case "add:to:": return two(+)
        case "from:subtract:": return two(-)
        case "multiply:by:": return two(*)
        case "divide:by:": return two(/)
        case "modulus:by:": return two { $0.truncatingRemainder(dividingBy: $1) }
        case "abs:": return numbers.first.flatMap { $0 }.map(abs)
        case "now": return Date()
        case "lowercase:": return (given.first as? String)?.lowercased()
        case "uppercase:": return (given.first as? String)?.uppercased()
        case "sum:", "count:", "min:", "max:", "average:":
            guard let first = given.first.flatMap({ $0 }) else { return name == "count:" ? 0 : nil }
            let summary = name == "average:" ? "@avg" : "@" + name.dropLast()
            return NamedValue.summary(summary, NamedValue.members(of: first) ?? [first])
        default: return nil
        }
    }
    private static func written(_ value: Any?) -> String {
        switch NamedValue.plain(value) {
        case nil: "nil"
        case let text as String: "\"\(text)\""
        case let object as NSManagedObject: "\(object.objectID)"
        case let value?:
            NamedValue.members(of: value).map { "{" + $0.map(written).joined(separator: ", ") + "}" } ?? "\(value)"
        }
    }
}
