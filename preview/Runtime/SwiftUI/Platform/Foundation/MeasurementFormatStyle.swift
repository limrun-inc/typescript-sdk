/// How much of the unit's name is written: "miles", "mi", or "mi" without a space.
public struct _MeasurementWidth: Hashable, Codable, Sendable {
    fileprivate let n: Int
    public static let wide = Self(n: 0), abbreviated = Self(n: 1), narrow = Self(n: 2)
}

extension Measurement where UnitType: Dimension {
    /// Writes a measurement in the units of the person's region, unless the usage is `asProvided`. Names are English.
    public struct FormatStyle: Foundation.FormatStyle, @unchecked Sendable {
        public typealias UnitWidth = _MeasurementWidth
        public var width: UnitWidth, locale: Locale, usage: MeasurementFormatUnitUsage<UnitType>
        public var numberFormatStyle: FloatingPointFormatStyle<Double>?

        public init(
            width: UnitWidth, locale: Locale = .autoupdatingCurrent,
            usage: MeasurementFormatUnitUsage<UnitType> = .general,
            numberFormatStyle: FloatingPointFormatStyle<Double>? = nil
        ) { (self.width, self.locale, self.usage, self.numberFormatStyle) = (width, locale, usage, numberFormatStyle) }

        public func locale(_ locale: Locale) -> Self {
            var new = self
            new.locale = locale
            return new
        }
        public func format(_ measurement: Measurement<UnitType>) -> String {
            var value = measurement.value
            var unit: Dimension = measurement.unit
            var number = numberFormatStyle ?? .number
            if !usage.isAsProvided {
                let units = RegionalUnits.of(measurement.unit, isMetric: locale.measurementSystem == .metric)
                if !units.isEmpty {
                    let base = measurement.unit.converter.baseUnitValue(fromValue: value)
                    let sizes = units.map { ($0, $0.converter.value(fromBaseUnitValue: base)) }
                    // The largest unit that there is at least one of.
                    (unit, value) = sizes.first { abs($0.1) >= 1 } ?? sizes.last!
                    if numberFormatStyle == nil, !(unit is UnitTemperature) {
                        number =
                            abs(value) < 100
                            ? number.precision(.significantDigits(1...2)) : number.precision(.fractionLength(0))
                    }
                }
            }
            let written = value.formatted(number.locale(locale))
            let name = UnitName.of(unit)
            switch width {
            case .wide: return "\(written) \(written == "1" ? name.one : name.many)"
            case .narrow: return written + name.narrow
            default: return written + (unit is UnitTemperature || unit is UnitAngle ? "" : " ") + name.short
            }
        }
    }
    public func formatted<S: Foundation.FormatStyle>(_ style: S) -> S.FormatOutput where S.FormatInput == Self {
        style.format(self)
    }
    public func formatted() -> String { formatted(FormatStyle(width: .abbreviated)) }
}
extension FormatStyle {
    public static func measurement<U: Dimension>(
        width: _MeasurementWidth, usage: MeasurementFormatUnitUsage<U> = .general,
        numberFormatStyle: FloatingPointFormatStyle<Double>? = nil
    ) -> Self where Self == Measurement<U>.FormatStyle {
        Self(width: width, usage: usage, numberFormatStyle: numberFormatStyle)
    }
}

/// What the measurement is for. The preview only tells apart whether the unit may change.
public struct MeasurementFormatUnitUsage<UnitType: Dimension>: Hashable, Codable, Sendable {
    fileprivate let isAsProvided: Bool
    public static var general: Self { Self(isAsProvided: false) }
    public static var asProvided: Self { Self(isAsProvided: true) }
}
extension MeasurementFormatUnitUsage where UnitType == UnitLength {
    public static var road: Self { .general }
}
extension MeasurementFormatUnitUsage where UnitType == UnitTemperature {
    public static var weather: Self { .general }
    public static var person: Self { .general }
}
extension MeasurementFormatUnitUsage where UnitType == UnitMass {
    public static var personWeight: Self { .general }
}

private enum RegionalUnits {
    /// The units that iOS picks from, largest first. None if it keeps the unit as it is.
    static func of(_ unit: Dimension, isMetric: Bool) -> [Dimension] {
        switch unit {
        case is UnitLength:
            isMetric
                ? [UnitLength.kilometers, UnitLength.meters, UnitLength.centimeters]
                : [UnitLength.miles, UnitLength.feet, UnitLength.inches]
        case is UnitMass:
            isMetric
                ? [UnitMass.metricTons, UnitMass.kilograms, UnitMass.grams, UnitMass.milligrams]
                : [UnitMass.shortTons, UnitMass.pounds, UnitMass.ounces]
        case is UnitVolume:
            isMetric
                ? [UnitVolume.cubicMeters, UnitVolume.cubicCentimeters]
                : [UnitVolume.cubicFeet, UnitVolume.cubicInches]
        case is UnitTemperature: [isMetric ? UnitTemperature.celsius : UnitTemperature.fahrenheit]
        case is UnitSpeed: [isMetric ? UnitSpeed.kilometersPerHour : UnitSpeed.milesPerHour]
        case is UnitEnergy: [UnitEnergy.kilowattHours]
        default: []
        }
    }
}

private struct UnitName {
    let short: String, one: String, many: String, narrow: String

    private static let known: [String: UnitName] = {
        func plain(_ short: String, _ one: String, narrow: String? = nil) -> UnitName {
            UnitName(short: short, one: one, many: one + "s", narrow: narrow ?? short)
        }
        let names: [(Dimension, UnitName)] = [
            (UnitLength.kilometers, plain("km", "kilometer")), (UnitLength.meters, plain("m", "meter")),
            (UnitLength.centimeters, plain("cm", "centimeter")), (UnitLength.millimeters, plain("mm", "millimeter")),
            (UnitLength.miles, plain("mi", "mile")), (UnitLength.yards, plain("yd", "yard")),
            (UnitLength.feet, UnitName(short: "ft", one: "foot", many: "feet", narrow: "′")),
            (UnitLength.inches, UnitName(short: "in", one: "inch", many: "inches", narrow: "″")),
            (UnitMass.metricTons, plain("t", "metric ton")), (UnitMass.shortTons, plain("tn", "ton")),
            (UnitMass.kilograms, plain("kg", "kilogram")), (UnitMass.grams, plain("g", "gram")),
            (UnitMass.milligrams, plain("mg", "milligram")), (UnitMass.ounces, plain("oz", "ounce")),
            (UnitMass.pounds, plain("lb", "pound", narrow: "#")),
            (UnitVolume.liters, plain("L", "liter")), (UnitVolume.milliliters, plain("mL", "milliliter")),
            (UnitVolume.cubicMeters, plain("m³", "cubic meter")),
            (UnitVolume.cubicCentimeters, plain("cm³", "cubic centimeter")),
            (UnitVolume.cubicFeet, UnitName(short: "ft³", one: "cubic foot", many: "cubic feet", narrow: "ft³")),
            (UnitVolume.cubicInches, UnitName(short: "in³", one: "cubic inch", many: "cubic inches", narrow: "in³")),
            (
                UnitTemperature.celsius,
                UnitName(short: "°C", one: "degree Celsius", many: "degrees Celsius", narrow: "°C")
            ),
            (
                UnitTemperature.fahrenheit,
                UnitName(short: "°F", one: "degree Fahrenheit", many: "degrees Fahrenheit", narrow: "°")
            ),
            (UnitDuration.hours, plain("hr", "hour", narrow: "h")),
            (UnitDuration.minutes, plain("min", "minute", narrow: "m")),
            (UnitDuration.seconds, plain("sec", "second", narrow: "s")),
            (
                UnitSpeed.kilometersPerHour,
                UnitName(short: "km/h", one: "kilometer per hour", many: "kilometers per hour", narrow: "km/h")
            ),
            (
                UnitSpeed.milesPerHour,
                UnitName(short: "mph", one: "mile per hour", many: "miles per hour", narrow: "mph")
            ),
            (
                UnitSpeed.metersPerSecond,
                UnitName(short: "m/s", one: "meter per second", many: "meters per second", narrow: "m/s")
            ),
            (UnitEnergy.kilocalories, plain("kcal", "kilocalorie")),
            (UnitEnergy.kilowattHours, plain("kWh", "kilowatt-hour")),
            (UnitAngle.degrees, plain("°", "degree")),
        ]
        return Dictionary(names.map { (key($0.0), $0.1) }, uniquingKeysWith: { first, _ in first })
    }()
    private static func key(_ unit: Dimension) -> String { "\(type(of: unit)) \(unit.symbol)" }
    /// A unit without a name here, such as one of the app's own, goes by its symbol.
    static func of(_ unit: Dimension) -> UnitName {
        known[key(unit)] ?? UnitName(short: unit.symbol, one: unit.symbol, many: unit.symbol, narrow: unit.symbol)
    }
}
extension UnitTemperature {
    /// The unit that people of a place use.
    public convenience init(forLocale locale: Locale, usage: MeasurementFormatUnitUsage<UnitTemperature> = .general) {
        let own = locale.measurementSystem == .us ? UnitTemperature.fahrenheit : .celsius
        self.init(symbol: own.symbol, converter: own.converter)
    }
}
