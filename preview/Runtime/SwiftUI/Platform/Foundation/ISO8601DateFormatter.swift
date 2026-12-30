import Foundation

/// Foundation's own stops the app here as soon as it gets a time zone. See Specs/Platform/Foundation.md.
open class ISO8601DateFormatter: Formatter, @unchecked Sendable {
    public typealias Options = Foundation.ISO8601DateFormatter.Options
    open var timeZone: TimeZone! = TimeZone(secondsFromGMT: 0)
    open var formatOptions: Options = .withInternetDateTime

    open class func string(
        from date: Date, timeZone: TimeZone, formatOptions: Options = .withInternetDateTime
    ) -> String {
        let formatter = ISO8601DateFormatter()
        (formatter.timeZone, formatter.formatOptions) = (timeZone, formatOptions)
        return formatter.string(from: date)
    }
    open override func string(for object: Any?) -> String? { (object as? Date).map(string) }

    private func has(_ option: Options) -> Bool { formatOptions.contains(option) }
    private var hasDate: Bool { has(.withYear) || has(.withMonth) || has(.withWeekOfYear) || has(.withDay) }
    private func calendar(_ zone: TimeZone) -> Calendar {
        var calendar = Calendar(identifier: .iso8601)
        calendar.timeZone = zone
        return calendar
    }

    open func string(from date: Date) -> String {
        let thousandths = (date.timeIntervalSince1970 * 1000).rounded()
        let seconds = (thousandths / 1000).rounded(.down)
        let day = Date(timeIntervalSince1970: seconds)
        let calendar = calendar(timeZone)
        let parts = calendar.dateComponents(
            [.year, .month, .day, .hour, .minute, .second, .weekOfYear, .yearForWeekOfYear, .weekday], from: day)
        func number(_ value: Int?, _ width: Int = 2) -> String { String(format: "%0\(width)d", value ?? 0) }

        var dates: [String] = []
        if has(.withYear) { dates.append(number(has(.withWeekOfYear) ? parts.yearForWeekOfYear : parts.year, 4)) }
        if has(.withMonth) { dates.append(number(parts.month)) }
        if has(.withWeekOfYear) { dates.append("W" + number(parts.weekOfYear)) }
        if has(.withDay) {
            if has(.withMonth) {
                dates.append(number(parts.day))
            } else if has(.withWeekOfYear) {
                dates.append(number(((parts.weekday ?? 1) + 5) % 7 + 1))
            } else {
                dates.append(number(calendar.ordinality(of: .day, in: .year, for: day), 3))
            }
        }
        var text = dates.joined(separator: has(.withDashSeparatorInDate) ? "-" : "")
        guard has(.withTime) else { return text + (has(.withTimeZone) ? zone(at: day) : "") }
        if hasDate { text += has(.withSpaceBetweenDateAndTime) ? " " : "T" }
        text += [parts.hour, parts.minute, parts.second].map { number($0) }
            .joined(separator: has(.withColonSeparatorInTime) ? ":" : "")
        if has(.withFractionalSeconds) { text += "." + number(Int(thousandths - seconds * 1000), 3) }
        return text + (has(.withTimeZone) ? zone(at: day) : "")
    }
    private func zone(at date: Date) -> String {
        let minutes = timeZone.secondsFromGMT(for: date) / 60
        if minutes == 0 { return "Z" }
        let colon = has(.withColonSeparatorInTimeZone) ? ":" : ""
        return (minutes < 0 ? "-" : "+") + String(format: "%02d\(colon)%02d", abs(minutes) / 60, abs(minutes) % 60)
    }

    /// Text after the date does not matter.
    open func date(from string: String) -> Date? {
        var text = string.drop { $0.isWhitespace }
        func take(_ mark: String, if wanted: Bool = true) -> Bool {
            guard wanted else { return true }
            guard text.hasPrefix(mark) else { return false }
            text.removeFirst(mark.count)
            return true
        }
        func number(_ width: Int, _ range: ClosedRange<Int>) -> Int? {
            let digits = text.prefix(width).prefix { $0.isASCII && $0.isNumber }
            text = text.dropFirst(digits.count)
            return Int(digits).flatMap { range.contains($0) ? $0 : nil }
        }
        var parts = DateComponents(year: 2000, month: 1, day: 1)
        var isFirst = true
        /// A part of the date, with the dash before it.
        func part(_ width: Int, _ range: ClosedRange<Int>, after mark: String = "") -> Int? {
            defer { isFirst = false }
            guard take("-", if: !isFirst && has(.withDashSeparatorInDate)), take(mark) else { return nil }
            return number(width, range)
        }
        if has(.withYear) {
            guard let year = part(4, 0...9999) else { return nil }
            parts.year = year
        }
        if has(.withMonth) {
            guard let month = part(2, 1...12) else { return nil }
            parts.month = month
        }
        if has(.withWeekOfYear) {
            guard let week = part(2, 1...53, after: "W") else { return nil }
            parts = DateComponents(weekday: 2, weekOfYear: week, yearForWeekOfYear: parts.year)
        }
        if has(.withDay) {
            if has(.withWeekOfYear), !has(.withMonth) {
                guard let day = part(2, 1...7) else { return nil }
                parts.weekday = day % 7 + 1
            } else {
                guard let day = has(.withMonth) ? part(2, 1...31) : part(3, 1...366) else { return nil }
                parts.day = day
            }
        }
        var thousandths = 0.0
        if has(.withTime) {
            let hasColons = has(.withColonSeparatorInTime)
            guard take(has(.withSpaceBetweenDateAndTime) ? " " : "T", if: hasDate),
                let hour = number(2, 0...23), take(":", if: hasColons),
                let minute = number(2, 0...59), take(":", if: hasColons), let second = number(2, 0...59)
            else { return nil }
            (parts.hour, parts.minute, parts.second) = (hour, minute, second)
            if has(.withFractionalSeconds) {
                guard take(".") else { return nil }
                let digits = text.prefix { $0.isASCII && $0.isNumber }
                guard let value = Double("0." + digits.prefix(3)), !digits.isEmpty else { return nil }
                thousandths = (value * 1000).rounded()
                text = text.dropFirst(digits.count)
            }
        }
        var zone: TimeZone = timeZone
        if has(.withTimeZone) {
            if text.first == "Z" || text.first == "z" {
                zone = .gmt
            } else {
                guard let sign = text.popFirst(), sign == "+" || sign == "-", let hours = number(2, 0...23) else {
                    return nil
                }
                if text.first == ":" { text.removeFirst() }
                let seconds = (hours * 60 + (number(2, 0...59) ?? 0)) * 60
                guard let known = TimeZone(secondsFromGMT: sign == "-" ? -seconds : seconds) else { return nil }
                zone = known
            }
        }
        return calendar(zone).date(from: parts).map {
            Date(timeIntervalSince1970: ($0.timeIntervalSince1970 * 1000 + thousandths) / 1000)
        }
    }
}
