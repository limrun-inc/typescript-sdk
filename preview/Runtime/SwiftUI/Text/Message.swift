/// A text that may have a translation: what a string literal in code says, with the values in it kept apart.
struct Message {
    struct Value {
        /// How the value stands in the key: "%@", "%lld".
        var specifier: String
        /// Set for numbers, which decide between plural forms.
        var number: Double?
        var show: (Locale) -> [Text.Seg]

        init(_ specifier: String, number: Double? = nil, segs: @escaping (Locale) -> [Text.Seg]) {
            self.specifier = specifier
            self.number = number
            show = segs
        }
        init(_ specifier: String, number: Double? = nil, _ text: @escaping (Locale) -> String) {
            self.init(specifier, number: number, segs: { [.init(.plain(text($0)))] })
        }

        /// The value as a translation asks for it, which may want other decimals than the code.
        func segs(_ wanted: String, _ locale: Locale) -> [Text.Seg] {
            guard let number, wanted != specifier, wanted.contains(where: { ".0".contains($0) }), let last = wanted.last
            else { return show(locale) }
            let text =
                "fFeEgGaA".contains(last)
                ? String(format: wanted, locale: locale, number)
                : String(
                    format: "%" + wanted.dropFirst().filter { !"hlqzjtL".contains($0) }, locale: locale, Int32(number))
            return [.init(.plain(text))]
        }
    }
    enum Part {
        case text(String), value(Value)
    }
    var parts: [Part] = []

    init(_ text: String) { parts = text.isEmpty ? [] : [.text(text)] }
    init(parts: [Part]) { self.parts = parts }

    private var values: [Value] { parts.compactMap { if case .value(let value) = $0 { value } else { nil } } }

    /// What to look up: "%lld nights in %@".
    var key: String {
        let hasValues = parts.contains { if case .value = $0 { true } else { false } }
        return parts.map {
            switch $0 {
            case .text(let text):
                hasValues && text.utf8.contains(UInt8(ascii: "%"))
                    ? text.replacingOccurrences(of: "%", with: "%%") : text
            case .value(let value): value.specifier
            }
        }.joined()
    }

    /// The text as the code has it.
    func segs(_ locale: Locale) -> [Text.Seg] {
        parts.flatMap { part in
            switch part {
            case .text(let text): [Text.Seg(.plain(text), md: true)]
            case .value(let value): value.show(locale)
            }
        }
    }

    /// The translation, or the text as the code has it.
    /// - Parameter followsLocale: Whether the locale decides the language too, as in a view, and not only formats.
    func translated(
        key: String? = nil, table: String?, bundle: Bundle?, _ locale: Locale, followsLocale: Bool
    ) -> [Text.Seg] {
        let bundle = bundle ?? .main
        guard let found = bundle.text(key ?? self.key, table: table, for: followsLocale ? locale : nil) else {
            return inflect(segs(locale))
        }
        return inflect(found.text.filled(values, language: found.language, locale))
    }
}

extension [Text.Seg] {
    /// The words alone, without marks for bold and the like taking effect.
    func words(_ locale: Locale) -> String {
        map { seg in
            switch seg.k {
            case .plain(let text): text
            case .image: ""
            case .date(let date, let style): style.text(date, locale)
            case .value(let show): show(locale)
            case .phrase(let phrase): phrase.segs(locale).words(locale)
            }
        }.joined()
    }
}

/// "^[2 night](inflect: true)" becomes "2 nights". English endings only.
private func inflect(_ segs: [Text.Seg]) -> [Text.Seg] {
    guard segs.contains(where: { if case .plain(let t) = $0.k { t.contains("](inflect: true)") } else { false } })
    else { return segs }
    var r = segs
    var open = false
    var one = false
    for i in r.indices {
        guard case .plain(var t) = r[i].k else { continue }
        if let a = t.range(of: "^[") {
            t.removeSubrange(a)
            open = true
            one = false
        }
        if open, !r[i].md { one = t == "1" }
        if open, let z = t.range(of: "](inflect: true)") {
            let w = t[..<z.lowerBound]
            let s =
                w.hasSuffix("y") && !["ay", "ey", "oy", "uy"].contains(where: w.hasSuffix)
                ? w.dropLast() + "ies" : ["s", "x", "ch", "sh"].contains(where: w.hasSuffix) ? w + "es" : w + "s"
            t = String(one || w.isEmpty ? w : s) + t[z.upperBound...]
            open = false
        }
        r[i].k = .plain(t)
    }
    return r
}
