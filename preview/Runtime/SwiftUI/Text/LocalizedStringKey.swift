public struct LocalizedStringKey: Equatable, ExpressibleByStringInterpolation {
    let message: Message
    public init(_ s: String) { message = Message(s) }
    public init(stringLiteral s: String) { message = Message(s) }
    public init(stringInterpolation i: StringInterpolation) { message = Message(parts: i.parts) }
    public static func == (a: Self, b: Self) -> Bool { a.plain == b.plain }
    var plain: String { Text(self).plain }

    public struct StringInterpolation: StringInterpolationProtocol {
        var parts: [Message.Part] = []
        public init(literalCapacity: Int, interpolationCount: Int) {}
        private mutating func add(_ value: Message.Value) { parts.append(.value(value)) }

        public mutating func appendLiteral(_ s: String) { if !s.isEmpty { parts.append(.text(s)) } }
        public mutating func appendInterpolation(_ s: String) { add(.init("%@") { _ in s }) }
        @_disfavoredOverload public mutating func appendInterpolation<T>(_ v: T) {
            let text = String(describing: v)
            add(.init("%@") { _ in text })
        }
        public mutating func appendInterpolation<T: _FormatSpecifiable>(_ v: T) {
            add(.init(T._specifier, number: v._number, v._text))
        }
        public mutating func appendInterpolation<T: CVarArg>(_ v: T, specifier: String) {
            let number =
                (v as? any BinaryInteger).map { Double($0) } ?? (v as? any BinaryFloatingPoint).map { Double($0) }
            add(.init(specifier, number: number) { String(format: specifier, locale: $0, v) })
        }
        public mutating func appendInterpolation<F: FormatStyle>(_ v: F.FormatInput, format: F)
        where F.FormatInput: Equatable, F.FormatOutput == String { add(.init("%@") { format.locale($0).format(v) }) }
        public mutating func appendInterpolation(_ v: Date, formatter: Formatter) { add(v, formatter) }
        public mutating func appendInterpolation<T: NSObject>(_ v: T, formatter: Formatter) { add(v, formatter) }
        public mutating func appendInterpolation<T: BinaryInteger>(_ v: T, formatter: Formatter) { add(v, formatter) }
        public mutating func appendInterpolation<T: BinaryFloatingPoint>(_ v: T, formatter: Formatter) {
            add(v, formatter)
        }
        private mutating func add(_ v: Any, _ formatter: Formatter) {
            let text = formatter.string(for: v) ?? ""
            add(.init("%@") { _ in text })
        }
        public mutating func appendInterpolation(_ t: Text) { add(.init("%@", segs: t.segs)) }
        public mutating func appendInterpolation(_ i: Image) { add(.init("%@", segs: { _ in [.init(.image(i))] })) }
        public mutating func appendInterpolation(_ d: Date, style: Text.DateStyle) {
            add(.init("%@", segs: { _ in [.init(.date(d, style))] }))
        }
        public mutating func appendInterpolation(_ a: AttributedString) { appendInterpolation(Text(a)) }
        public mutating func appendInterpolation(_ r: LocalizedStringResource) { appendInterpolation(Text(r)) }
    }
}

/// Numbers whose place in a key tells their type.
public protocol _FormatSpecifiable {
    static var _specifier: String { get }
    var _number: Double { get }
    func _text(_ locale: Locale) -> String
}

extension _FormatSpecifiable where Self: BinaryInteger {
    public var _number: Double { Double(self) }
    public func _text(_ locale: Locale) -> String { IntegerFormatStyle<Self>(locale: locale).format(self) }
}

extension _FormatSpecifiable where Self: BinaryFloatingPoint {
    public var _number: Double { Double(self) }
    public func _text(_ locale: Locale) -> String { String(format: "%f", locale: locale, Double(self)) }
}

extension Int: _FormatSpecifiable { public static var _specifier: String { "%lld" } }

extension Int32: _FormatSpecifiable { public static var _specifier: String { "%d" } }

extension Int64: _FormatSpecifiable { public static var _specifier: String { "%lld" } }

extension UInt: _FormatSpecifiable { public static var _specifier: String { "%llu" } }

extension UInt32: _FormatSpecifiable { public static var _specifier: String { "%u" } }

extension UInt64: _FormatSpecifiable { public static var _specifier: String { "%llu" } }

extension Double: _FormatSpecifiable { public static var _specifier: String { "%lf" } }

extension Float: _FormatSpecifiable { public static var _specifier: String { "%f" } }

extension CGFloat: _FormatSpecifiable { public static var _specifier: String { "%lf" } }
