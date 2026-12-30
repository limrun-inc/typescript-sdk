public final class RelativeDateTimeFormatter: @unchecked Sendable {
    public enum UnitsStyle: Sendable { case full, spellOut, short, abbreviated }
    public enum DateTimeStyle: Sendable { case numeric, named }
    public var unitsStyle = UnitsStyle.full, dateTimeStyle = DateTimeStyle.numeric, locale: Locale?
    public init() {}
    public func localizedString(for d: Date, relativeTo r: Date) -> String {
        localizedString(fromTimeInterval: d.timeIntervalSince(r))
    }
    public func localizedString(fromTimeInterval t: TimeInterval) -> String {
        let a = abs(t)
        let (n, f, s): (Int, String, String) =
            a < 60
            ? (Int(a), "second", "sec.")
            : a < 3600
                ? (Int(a / 60), "minute", "min.")
                : a < 86400
                    ? (Int(a / 3600), "hour", "hr.")
                    : a < 604800
                        ? (Int(a / 86400), "day", "day")
                        : a < 2_629_800
                            ? (Int(a / 604800), "week", "wk.")
                            : a < 31_557_600
                                ? (Int(a / 2_629_800), "month", "mo.") : (Int(a / 31_557_600), "year", "yr.")
        if dateTimeStyle == .named {
            if n == 0 { return "now" }
            if f == "day", n == 1 { return t < 0 ? "yesterday" : "tomorrow" }
        }
        let u =
            unitsStyle == .abbreviated
            ? "\(n)\(f == "month" ? "mo" : String(f.first!))"
            : unitsStyle == .short ? "\(n) \(s)" : "\(n) \(f)\(n == 1 ? "" : "s")"
        return t <= 0 ? u + " ago" : "in " + u
    }
}
