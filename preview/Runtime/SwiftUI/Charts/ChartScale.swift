/// The values along one side of a chart, and where each one goes. Specs/Drawing/Charts.md has the measurements.
struct ChartScale {
    enum Kind { case names([String]), numbers(isWhole: Bool), dates }
    let kind: Kind
    var low = 0.0, high = 1.0
    /// Set where the app gave the range; the default one ends at round values.
    var isGiven = false

    var names: [String]? { if case .names(let names) = kind { names } else { nil } }

    /// `extra` are the ends of stacked marks, which no single value has.
    init?(_ values: [ChartValue], extra: [Double], given: ChartDomain?, count: Int) {
        guard let first = values.first?.value ?? given?.values.first else { return nil }
        switch first {
        case .text:
            var seen = Set<String>()
            let all = given?.values ?? values.map(\.value)
            kind = .names(all.map(\.name).filter { seen.insert($0).inserted })
            return
        case .date: kind = .dates
        case .number: kind = .numbers(isWhole: values.allSatisfy(\.isWhole) && !values.isEmpty)
        }
        if let given, given.values.count > 1 {
            let numbers = given.values.compactMap(\.number)
            (low, high, isGiven) = (numbers.min() ?? 0, numbers.max() ?? 1, true)
        } else {
            let numbers = values.flatMap { value -> [Double] in
                if let all = value.interval { return [all.lowerBound, all.upperBound] }
                return value.value.number.map { [$0] } ?? []
            }
            (low, high) = ((numbers + extra).min() ?? 0, (numbers + extra).max() ?? 1)
            if case .numbers = kind {
                if given?.hasZero ?? true { (low, high) = (min(low, 0), max(high, 0)) }
                if low == high { high = low + 1 }
                let step = step(count: count)
                (low, high) = ((low / step + 1e-9).rounded(.down) * step, (high / step - 1e-9).rounded(.up) * step)
            }
        }
        if low == high { (low, high) = (low - 0.5, high + 0.5) }
    }

    /// Room for one name, as a part of the whole.
    var band: Double { names.map { 1 / Double(max(1, $0.count)) } ?? 0 }

    func part(of number: Double) -> Double { (number - low) / (high - low) }
    /// The middle of where a value goes, from 0 to 1.
    func part(of value: ChartValue) -> Double? {
        if let names { return names.firstIndex(of: value.value.name).map { (Double($0) + 0.5) * band } }
        return value.middle.map(part(of:))
    }
    func part(of value: _Plotted) -> Double? { part(of: ChartValue(label: "", value: value)) }
    func value(at part: Double) -> _Plotted? {
        switch kind {
        case .names(let names):
            names.isEmpty ? nil : .text(names[min(names.count - 1, max(0, Int(part * Double(names.count))))])
        case .numbers: .number(low + part * (high - low))
        case .dates: .date(Date(timeIntervalSinceReferenceDate: low + part * (high - low)))
        }
    }

    // MARK: Ticks

    /// Steps of 1, 2 or 5 times a power of ten, or 25, 250 and so on. Of those that give one gap less than there are
    /// ticks, or two less, the one with the least empty room is used.
    private func step(count: Int) -> Double {
        let most = Double(max(1, count - 1))
        let power = pow(10, log10((high - low) / most).rounded(.down))
        var isWhole = false
        if case .numbers(true) = kind { isWhole = true }
        var valid: [(step: Double, gaps: Double)] = []
        for factor in [1, 2, 2.5, 5, 10, 20, 25, 50] {
            let step = factor * power
            let isHalf = factor == 2.5 || factor == 25
            if (isWhole || isHalf) && (step < 1 || abs(step - step.rounded()) > 1e-6) { continue }
            let gaps = (high / step - 1e-9).rounded(.up) - (low / step + 1e-9).rounded(.down)
            if gaps <= most { valid.append((step, gaps)) }
        }
        let good = valid.filter { $0.gaps >= most - 1 }
        return good.min { $0.step * $0.gaps < $1.step * $1.gaps - 1e-9 }?.step ?? valid.first?.step
            ?? max(1, high - low)
    }

    func ticks(count: Int = 5) -> [_Plotted] {
        switch kind {
        case .names(let names): return names.map { .text($0) }
        case .numbers: return ticks(every: step(count: count))
        case .dates:
            let (unit, count) = dateStep(count: count)
            return ticks(every: unit, count: count)
        }
    }
    func ticks(every step: Double) -> [_Plotted] {
        guard step > 0, (high - low) / step < 1000 else { return [] }
        let first = Int((low / step - 1e-9).rounded(.up))
        let last = Int((high / step + 1e-9).rounded(.down))
        return first > last ? [] : (first...last).map { .number(Double($0) * step) }
    }

    private static let dateSteps: [(Calendar.Component, Int, Double)] = [
        (.second, 1, 1), (.second, 5, 5), (.second, 15, 15), (.second, 30, 30), (.minute, 1, 60), (.minute, 5, 300),
        (.minute, 15, 900), (.minute, 30, 1800), (.hour, 1, 3600), (.hour, 3, 10800), (.hour, 6, 21600),
        (.hour, 12, 43200), (.day, 1, 86400), (.day, 2, 172_800), (.weekOfYear, 1, 604_800),
        (.weekOfYear, 2, 1_209_600), (.month, 1, 2_629_800), (.month, 2, 5_259_600), (.month, 3, 7_889_400),
        (.month, 6, 15_778_800), (.year, 1, 31_557_600), (.year, 2, 63_115_200), (.year, 5, 157_788_000),
        (.year, 10, 315_576_000),
    ]
    private func dateStep(count: Int) -> (unit: Calendar.Component, count: Int) {
        let most = Double(count) - 0.7
        let step = Self.dateSteps.first { (high - low) / $0.2 <= most } ?? (.year, 10, 0)
        return (step.0, step.1)
    }
    func ticks(every unit: Calendar.Component, count: Int) -> [_Plotted] {
        let calendar = Calendar.current
        let (from, to) = (Date(timeIntervalSinceReferenceDate: low), Date(timeIntervalSinceReferenceDate: high))
        // Hours and minutes count from the start of the day, everything else from the start of its unit.
        let isPartOfDay = [.hour, .minute, .second].contains(unit)
        guard
            var date = isPartOfDay ? calendar.startOfDay(for: from) : calendar.dateInterval(of: unit, for: from)?.start
        else { return [] }
        var all: [_Plotted] = []
        for _ in 0..<2000 where date <= to {
            if date >= from { all.append(.date(date)) }
            guard let next = calendar.date(byAdding: unit, value: max(1, count), to: date) else { break }
            date = next
            if all.count > 200 { break }
        }
        return all
    }

    /// What an axis writes for a value if the app does not say.
    func text(_ value: _Plotted) -> String {
        guard case .date(let date) = value else { return value.name }
        switch dateStep(count: 5).unit {
        case .second: return date.formatted(.dateTime.minute().second())
        case .minute: return date.formatted(.dateTime.hour().minute())
        case .hour: return date.formatted(.dateTime.hour())
        case .month:
            // Only a range of more than a year needs the year.
            return high - low > 370 * 86400
                ? date.formatted(.dateTime.month(.abbreviated).year()) : date.formatted(.dateTime.month(.abbreviated))
        case .year: return date.formatted(.dateTime.year())
        default: return date.formatted(.dateTime.month(.abbreviated).day())
        }
    }
}

/// The range an app gives an axis.
struct ChartDomain { var values: [_Plotted], hasZero = true }
public protocol ScaleDomain { var _values: [_Plotted] { get } }
extension ClosedRange: ScaleDomain where Bound: Plottable {
    public var _values: [_Plotted] { [lowerBound.plotted, upperBound.plotted] }
}
extension Array: ScaleDomain where Element: Plottable { public var _values: [_Plotted] { map(\.plotted) } }
public struct AutomaticScaleDomain: ScaleDomain {
    let hasZero: Bool
    public var _values: [_Plotted] { [] }
}
extension ScaleDomain where Self == AutomaticScaleDomain {
    public static var automatic: Self { Self(hasZero: true) }
    public static func automatic(includesZero: Bool? = nil, reversed: Bool? = nil) -> Self {
        Self(hasZero: includesZero ?? true)
    }
}
