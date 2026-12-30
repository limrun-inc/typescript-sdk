/// Values that have a place on an axis of a chart.
public protocol Plottable {
    associatedtype PrimitivePlottable: PrimitivePlottableProtocol
    var primitivePlottable: PrimitivePlottable { get }
    init?(primitivePlottable: PrimitivePlottable)
}
public protocol PrimitivePlottableProtocol: Plottable {
    var _plotted: _Plotted { get }
    static func _from(_ value: _Plotted) -> Self?
    static var _isWhole: Bool { get }
}
extension PrimitivePlottableProtocol where PrimitivePlottable == Self {
    public var primitivePlottable: Self { self }
    public init?(primitivePlottable: Self) { self = primitivePlottable }
}
extension Plottable where Self: RawRepresentable, RawValue: PrimitivePlottableProtocol {
    public var primitivePlottable: RawValue { rawValue }
    public init?(primitivePlottable: RawValue) { self.init(rawValue: primitivePlottable) }
}

/// What a value is to an axis: a place on a line, a moment, or one of several names.
public enum _Plotted: Hashable {
    case number(Double), date(Date), text(String)

    var number: Double? {
        switch self {
        case .number(let number): number
        case .date(let date): date.timeIntervalSinceReferenceDate
        case .text: nil
        }
    }
    var name: String {
        switch self {
        case .number(let number): number.formatted()
        case .date(let date): date.formatted(date: .abbreviated, time: .omitted)
        case .text(let text): text
        }
    }
}

extension BinaryInteger where Self: PrimitivePlottableProtocol {
    public var _plotted: _Plotted { .number(Double(self)) }
    public static func _from(_ value: _Plotted) -> Self? {
        value.number.map { Self($0.rounded(.toNearestOrAwayFromZero)) }
    }
    public static var _isWhole: Bool { true }
}
extension BinaryFloatingPoint where Self: PrimitivePlottableProtocol {
    public var _plotted: _Plotted { .number(Double(self)) }
    public static func _from(_ value: _Plotted) -> Self? { value.number.map { Self($0) } }
    public static var _isWhole: Bool { false }
}
extension Int: PrimitivePlottableProtocol { public typealias PrimitivePlottable = Int }
extension Int8: PrimitivePlottableProtocol { public typealias PrimitivePlottable = Int8 }
extension Int16: PrimitivePlottableProtocol { public typealias PrimitivePlottable = Int16 }
extension Int32: PrimitivePlottableProtocol { public typealias PrimitivePlottable = Int32 }
extension Int64: PrimitivePlottableProtocol { public typealias PrimitivePlottable = Int64 }
extension UInt: PrimitivePlottableProtocol { public typealias PrimitivePlottable = UInt }
extension UInt8: PrimitivePlottableProtocol { public typealias PrimitivePlottable = UInt8 }
extension UInt16: PrimitivePlottableProtocol { public typealias PrimitivePlottable = UInt16 }
extension UInt32: PrimitivePlottableProtocol { public typealias PrimitivePlottable = UInt32 }
extension UInt64: PrimitivePlottableProtocol { public typealias PrimitivePlottable = UInt64 }
extension Double: PrimitivePlottableProtocol { public typealias PrimitivePlottable = Double }
extension Float: PrimitivePlottableProtocol { public typealias PrimitivePlottable = Float }
extension CGFloat: PrimitivePlottableProtocol { public typealias PrimitivePlottable = CGFloat }
extension Decimal: PrimitivePlottableProtocol {
    public typealias PrimitivePlottable = Decimal
    public static var _isWhole: Bool { false }
    public var _plotted: _Plotted { .number(NSDecimalNumber(decimal: self).doubleValue) }
    public static func _from(_ value: _Plotted) -> Decimal? { value.number.map { Decimal($0) } }
}
extension String: PrimitivePlottableProtocol {
    public typealias PrimitivePlottable = String
    public static var _isWhole: Bool { false }
    public var _plotted: _Plotted { .text(self) }
    public static func _from(_ value: _Plotted) -> String? {
        if case .text(let text) = value { text } else { nil }
    }
}
extension Date: PrimitivePlottableProtocol {
    public typealias PrimitivePlottable = Date
    public static var _isWhole: Bool { false }
    public var _plotted: _Plotted { .date(self) }
    public static func _from(_ value: _Plotted) -> Date? {
        value.number.map { Date(timeIntervalSinceReferenceDate: $0) }
    }
}

extension Plottable {
    var plotted: _Plotted { primitivePlottable._plotted }
    static func from(_ value: _Plotted) -> Self? {
        PrimitivePlottable._from(value).flatMap { Self(primitivePlottable: $0) }
    }
}

/// A value with the name of what it says.
public struct PlottableValue<Value: Plottable> {
    let label: Text, value: Value
    var unit: Calendar.Component?, calendar = Calendar.current

    var plotted: ChartValue {
        ChartValue(
            label: label.plain, value: value.plotted, unit: unit, calendar: calendar,
            isWhole: Value.PrimitivePlottable._isWhole)
    }
}
extension PlottableValue {
    public static func value(_ label: LocalizedStringKey, _ value: Value) -> Self {
        Self(label: Text(label), value: value)
    }
    @_disfavoredOverload public static func value(_ label: some StringProtocol, _ value: Value) -> Self {
        Self(label: Text(label), value: value)
    }
    public static func value(_ label: Text, _ value: Value) -> Self { Self(label: label, value: value) }
}
extension PlottableValue where Value == Date {
    public static func value(
        _ label: LocalizedStringKey, _ value: Date, unit: Calendar.Component, calendar: Calendar = .current
    ) -> Self { Self(label: Text(label), value: value, unit: unit, calendar: calendar) }
    @_disfavoredOverload public static func value(
        _ label: some StringProtocol, _ value: Date, unit: Calendar.Component, calendar: Calendar = .current
    ) -> Self { Self(label: Text(label), value: value, unit: unit, calendar: calendar) }
    public static func value(
        _ label: Text, _ value: Date, unit: Calendar.Component, calendar: Calendar = .current
    ) -> Self { Self(label: label, value: value, unit: unit, calendar: calendar) }
}

struct ChartValue {
    let label: String, value: _Plotted
    var unit: Calendar.Component?, calendar = Calendar.current, isWhole = false

    /// The day, month or other unit that a date belongs to.
    var interval: ClosedRange<Double>? {
        guard let unit, case .date(let date) = value, let all = calendar.dateInterval(of: unit, for: date) else {
            return nil
        }
        return all.start.timeIntervalSinceReferenceDate...all.end.timeIntervalSinceReferenceDate
    }
    /// Where a point for this value goes: in the middle of its unit.
    var middle: Double? { interval.map { ($0.lowerBound + $0.upperBound) / 2 } ?? value.number }
}
