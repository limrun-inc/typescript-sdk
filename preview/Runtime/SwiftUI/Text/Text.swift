public struct Text: Equatable, @unchecked Sendable {
    enum K {
        case plain(String), image(Image), date(Date, DateStyle)
        /// Something with formats of its own, which wait for a locale.
        case value((Locale) -> String)
        case phrase(Phrase)
    }
    /// A text to translate once the language is known.
    struct Phrase {
        var message: Message
        /// Set when it is not the text itself.
        var key: String?
        var table: String?
        var bundle: Bundle?
        func segs(_ locale: Locale, followsLocale: Bool = true) -> [Seg] {
            message.translated(key: key, table: table, bundle: bundle, locale, followsLocale: followsLocale)
        }
    }
    struct Seg {
        var k: K, md = false
        var font: Font?, weight: Font.Weight?, italic = false, color: (any ShapeStyle)?, underline = false,
            strike = false, tracking: CGFloat?, mono = false, code = false, link: URL?, baseline: CGFloat = 0,
            design: Font.Design?, bg: Color?
        init(_ k: K, md: Bool = false) {
            self.k = k
            self.md = md
        }
        /// Takes on the style of the text it is in, where it has none.
        func styled(_ outer: Seg) -> Seg {
            var seg = self
            seg.font = seg.font ?? outer.font
            seg.weight = seg.weight ?? outer.weight
            seg.italic = seg.italic || outer.italic
            seg.color = seg.color ?? outer.color
            seg.underline = seg.underline || outer.underline
            seg.strike = seg.strike || outer.strike
            seg.tracking = seg.tracking ?? outer.tracking
            seg.mono = seg.mono || outer.mono
            seg.code = seg.code || outer.code
            seg.link = seg.link ?? outer.link
            if seg.baseline == 0 { seg.baseline = outer.baseline }
            seg.design = seg.design ?? outer.design
            seg.bg = seg.bg ?? outer.bg
            return seg
        }
    }
    private var parts: [Seg]
    init(segs: [Seg]) { parts = segs }

    /// What to show in a locale: words in its language, and values with its formats.
    func segs(_ locale: Locale) -> [Seg] {
        var isDone = true
        for part in parts {
            switch part.k {
            case .value, .phrase: isDone = false
            default: break
            }
        }
        if isDone { return parts }
        return parts.flatMap { part in
            switch part.k {
            case .value(let show):
                var seg = part
                seg.k = .plain(show(locale))
                return [seg]
            case .phrase(let phrase):
                return phrase.segs(locale).flatMap { Text(segs: [$0]).segs(locale) }.map { $0.styled(part) }
            default: return [part]
            }
        }
    }
    public static func == (a: Text, b: Text) -> Bool { a.plain == b.plain }

    public init(_ k: LocalizedStringKey, tableName: String? = nil, bundle: Bundle? = nil, comment: StaticString? = nil)
    { parts = [Seg(.phrase(.init(message: k.message, table: tableName, bundle: bundle)))] }
    @_disfavoredOverload public init(_ r: LocalizedStringResource) { parts = [Seg(.phrase(r.phrase))] }
    @_disfavoredOverload public init<S: StringProtocol>(_ s: S) { parts = [Seg(.plain(String(s)))] }
    public init(verbatim s: String) { parts = [Seg(.plain(s))] }
    public init(_ i: Image) { parts = [Seg(.image(i))] }
    public init(_ d: Date, style: DateStyle) { parts = [Seg(.date(d, style))] }
    public init(_ r: ClosedRange<Date>) {
        parts = [Seg(.plain((r.lowerBound..<r.upperBound).formatted(date: .omitted, time: .shortened)))]
    }
    public init(
        timerInterval r: ClosedRange<Date>, pauseTime: Date? = nil, countsDown: Bool = true, showsHours: Bool = true
    ) { parts = [Seg(.date(countsDown ? r.upperBound : r.lowerBound, .timer))] }
    public init<F: FormatStyle>(_ v: F.FormatInput, format: F)
    where F.FormatInput: Equatable, F.FormatOutput == String { parts = [Seg(.value { format.locale($0).format(v) })] }
    public init<T: AnyObject>(_ v: T, formatter: Formatter) { parts = [Seg(.plain(formatter.string(for: v) ?? ""))] }
    public init<T>(_ v: T, formatter: Formatter) { parts = [Seg(.plain(formatter.string(for: v) ?? ""))] }
    // Both are written as a string in quotes, and that must mean a key.
    @_disfavoredOverload public init(_ a: AttributedString) {
        parts = a.runs.map { r in
            var s = Seg(.plain(String(a[r.range].characters)))
            s.link = r[AttributeScopes.FoundationAttributes.LinkAttribute.self]
            let intent = r[AttributeScopes.SwiftUIAttributes.I.self] ?? []
            if intent.contains(.stronglyEmphasized) { s.weight = .emphasized }
            s.italic = intent.contains(.emphasized)
            s.code = intent.contains(.code)
            s.strike = intent.contains(.strikethrough)
            if let f = r[AttributeScopes.SwiftUIAttributes.F.self] { s.font = f }
            if let c = r[AttributeScopes.SwiftUIAttributes.C.self] { s.color = c }
            s.bg = r[AttributeScopes.SwiftUIAttributes.B.self]
            if r[AttributeScopes.SwiftUIAttributes.U.self] != nil { s.underline = true }
            if r[AttributeScopes.SwiftUIAttributes.S.self] != nil { s.strike = true }
            s.tracking = r[AttributeScopes.SwiftUIAttributes.T.self] ?? r[AttributeScopes.SwiftUIAttributes.K.self]
            s.baseline = r[AttributeScopes.SwiftUIAttributes.O.self] ?? 0
            return s
        }
    }

    public struct DateStyle: Sendable, Hashable {
        let n: Int
        public static let time = Self(n: 0), date = Self(n: 1), relative = Self(n: 2), offset = Self(n: 3),
            timer = Self(n: 4)
        func text(_ d: Date, _ locale: Locale = .current) -> String {
            let s = Int(abs(d.timeIntervalSinceNow))
            switch n {
            case 0: return d.formatted(.dateTime.hour().minute().locale(locale))
            case 1: return d.formatted(.dateTime.day().month(.wide).year().locale(locale))
            case 4:
                return s >= 3600
                    ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60)
                    : String(format: "%d:%02d", s / 60, s % 60)
            default:
                let r =
                    s >= 86400
                    ? "\(s / 86400) day\(s / 86400 == 1 ? "" : "s"), \(s / 3600 % 24) hr"
                    : s >= 3600
                        ? "\(s / 3600) hr, \(s / 60 % 60) min" : s >= 60 ? "\(s / 60) min, \(s % 60) sec" : "\(s) sec"
                return n == 3 ? (d.timeIntervalSinceNow < 0 ? "+" : "-") + r : r
            }
        }
        var live: Bool { n >= 2 }
    }
    public enum Case: Hashable, Sendable { case uppercase, lowercase }
    public enum TruncationMode: Hashable, Sendable { case head, tail, middle }
    public struct LineStyle: Hashable, Sendable {
        public enum Pattern: Hashable, Sendable { case solid, dash, dot, dashDot, dashDotDot }
        public static let single = LineStyle()
        public init(pattern: Pattern = .solid, color: Color? = nil) {}
    }

    private func map(_ f: (inout Seg) -> Void) -> Text {
        var t = self
        for i in t.parts.indices { f(&t.parts[i]) }
        return t
    }
    public func font(_ f: Font?) -> Text { map { if $0.font == nil { $0.font = f } } }
    public func fontWeight(_ w: Font.Weight?) -> Text { map { if $0.weight == nil { $0.weight = w } } }
    public func bold() -> Text { fontWeight(.emphasized) }
    public func bold(_ on: Bool) -> Text { on ? bold() : self }
    public func italic() -> Text { map { $0.italic = true } }
    public func italic(_ on: Bool) -> Text { on ? italic() : self }
    public func foregroundColor(_ c: Color?) -> Text { map { if $0.color == nil { $0.color = c } } }
    public func foregroundStyle<S: ShapeStyle>(_ s: S) -> Text { map { if $0.color == nil { $0.color = s } } }
    public func underline(_ on: Bool = true, color: Color? = nil) -> Text { map { $0.underline = on } }
    public func underline(_ on: Bool = true, pattern: LineStyle.Pattern, color: Color? = nil) -> Text { underline(on) }
    public func strikethrough(_ on: Bool = true, color: Color? = nil) -> Text { map { $0.strike = on } }
    public func strikethrough(_ on: Bool = true, pattern: LineStyle.Pattern, color: Color? = nil) -> Text {
        strikethrough(on)
    }
    public func kerning(_ k: CGFloat) -> Text { map { $0.tracking = k } }
    public func tracking(_ k: CGFloat) -> Text { map { $0.tracking = k } }
    public func baselineOffset(_ v: CGFloat) -> Text { map { $0.baseline = v } }
    public func monospacedDigit() -> Text { map { $0.mono = true } }
    public func monospaced(_ on: Bool = true) -> Text { map { if on { $0.design = .monospaced } } }
    public func fontDesign(_ d: Font.Design?) -> Text { map { $0.design = d } }
    public func fontWidth(_ w: Font.Width?) -> Text { self }
    public static func + (a: Text, b: Text) -> Text { Text(segs: a.parts + b.parts) }

    /// The words in the app's language.
    var plain: String { markdown(segs(.current)).words(.current) }
}

extension Text: View {
    public var body: Never { fatalError() }
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] { [TextElement(ctx, self)] }
}
