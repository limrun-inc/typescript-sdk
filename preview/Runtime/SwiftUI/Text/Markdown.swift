/// Parses runs of literal text together with the values between them, so "**\(n) nights**" is bold as a whole.
func markdown(_ all: [Text.Seg]) -> [Text.Seg] {
    func marked(_ s: Text.Seg) -> Bool {
        if s.md, case .plain(let t) = s.k { t.utf8.contains { "*_`[~\\".utf8.contains($0) } } else { false }
    }
    guard all.contains(where: marked) else { return all }
    if all.count == 1 { return markdown(all[0]) }
    // Each value stands in the text as one private-use character while the marks are read.
    var joined = ""
    var base = all.first { $0.md }!
    let first = UnicodeScalar(0xF0000)!.value
    for (i, s) in all.enumerated() {
        if s.md, case .plain(let t) = s.k {
            joined += t
        } else {
            joined.unicodeScalars.append(UnicodeScalar(first + UInt32(i))!)
        }
    }
    base.k = .plain(joined)
    base.md = true
    var out: [Text.Seg] = []
    for m in markdown(base) {
        guard case .plain(let t) = m.k else { continue }
        var buf = ""
        func flush() {
            if !buf.isEmpty {
                var x = m
                x.k = .plain(buf)
                out.append(x)
                buf = ""
            }
        }
        for u in t.unicodeScalars {
            if u.value >= first, Int(u.value - first) < all.count {
                flush()
                var v = all[Int(u.value - first)]
                v.weight = v.weight ?? m.weight
                v.italic = v.italic || m.italic
                v.strike = v.strike || m.strike
                v.code = v.code || m.code
                v.link = v.link ?? m.link
                out.append(v)
            } else {
                buf.unicodeScalars.append(u)
            }
        }
        flush()
    }
    return out
}

/// Inline Markdown in localized literals: bold, italic, code, strikethrough, links.
func markdown(_ s: Text.Seg) -> [Text.Seg] {
    guard case .plain(let t) = s.k else { return [s] }
    let c = Array(t)
    var out: [Text.Seg] = []
    var cur = s
    var buf = ""
    var i = 0
    var open: [String] = []
    cur.md = false
    func flush() {
        if !buf.isEmpty {
            var x = cur
            x.k = .plain(buf)
            out.append(x)
            buf = ""
        }
    }
    func at(_ m: String, _ i: Int) -> Bool {
        let m = Array(m)
        return i + m.count <= c.count && Array(c[i..<(i + m.count)]) == m
    }
    func find(_ m: String, from: Int) -> Int? {
        var j = from
        while j < c.count {
            if at(m, j), c[j - 1] != " " { return j }
            j += 1
        }
        return nil
    }
    func style(_ m: String, _ on: Bool) {
        switch m {
        case "**", "__": cur.weight = on ? .emphasized : s.weight
        case "~~": cur.strike = on || s.strike
        default: cur.italic = on || s.italic
        }
    }
    outer: while i < c.count {
        if c[i] == "\\", i + 1 < c.count, c[i + 1].isPunctuation || c[i + 1].isSymbol {
            buf.append(c[i + 1])
            i += 2
            continue
        }
        if c[i] == "`", let e = find("`", from: i + 2) {
            flush()
            var x = cur
            x.code = true
            x.k = .plain(String(c[(i + 1)..<e]))
            out.append(x)
            i = e + 1
            continue
        }
        if c[i] == "[", let e = find("](", from: i + 2), let z = c[e...].firstIndex(of: ")"),
            let u = URL(string: String(c[(e + 2)..<z]))
        {
            flush()
            var x = cur
            x.md = true
            x.k = .plain(String(c[(i + 1)..<e]))
            x.link = u
            out += markdown(x)
            i = z + 1
            continue
        }
        for m in ["**", "__", "~~", "*", "_"] where at(m, i) {
            if open.last == m, i > 0, c[i - 1] != " " {
                flush()
                style(m, false)
                open.removeLast()
                i += m.count
                continue outer
            }
            // An opening mark hugs the next word, does not sit inside one, and is closed later.
            let next = i + m.count
            let inWord = m.first == "_" && i > 0 && (c[i - 1].isLetter || c[i - 1].isNumber)
            if !open.contains(m), !inWord, next < c.count, c[next] != " ", find(m, from: next + 1) != nil {
                flush()
                style(m, true)
                open.append(m)
                i = next
                continue outer
            }
        }
        buf.append(c[i])
        i += 1
    }
    flush()
    return out
}
