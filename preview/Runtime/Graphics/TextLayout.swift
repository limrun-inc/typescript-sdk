import Foundation

/// A stretch of text in one style.
package struct TextRun: Equatable, Sendable {
    package var text: String, face: FontFace
    /// Nil takes the fill of the whole text.
    package var fill: Fill?
    package var isUnderlined = false, isStruck = false, raise: CGFloat = 0
    package var background: RGBA?, link: String?
    /// A symbol in place of the text, as wide and high as given, `drop` below the baseline. `ink` is the
    /// part of it that is drawn on.
    package var symbol: Symbol?
    package struct Symbol: Equatable, Sendable {
        package var drawing: SymbolDrawing, size: CGSize, ink: CGRect, drop: CGFloat
        package init(_ drawing: SymbolDrawing, size: CGSize, ink: CGRect, drop: CGFloat) {
            self.drawing = drawing
            self.size = size
            self.ink = ink
            self.drop = drop
        }
    }
    package init(_ text: String, _ face: FontFace, fill: Fill? = nil) {
        self.text = text
        self.face = face
        self.fill = fill
    }
    var width: CGFloat { symbol.map(\.size.width) ?? TextMeasuring.width(text, face) }
}

/// Text broken into lines, with a place for every part. All coordinates are from the top left.
package struct TextLayout: Equatable, Sendable {
    package struct Piece: Equatable, Sendable {
        package var run: Int, text: String, x: CGFloat, width: CGFloat
        package init(run: Int, text: String, x: CGFloat, width: CGFloat) {
            (self.run, self.text, self.x, self.width) = (run, text, x, width)
        }
    }
    package struct Line: Equatable, Sendable {
        package var pieces: [Piece], width: CGFloat, baseline: CGFloat
        package init(pieces: [Piece], width: CGFloat, baseline: CGFloat) {
            (self.pieces, self.width, self.baseline) = (pieces, width, baseline)
        }
    }
    package enum Truncation: Sendable { case head, middle, tail }

    package var runs: [TextRun], lines: [Line], size: CGSize, isTruncated = false

    private struct Key: Hashable {
        var texts: [String], faces: [FontFace], limit: CGFloat, maximum: Int?, truncation: Truncation,
            heights: [CGFloat], keepsWordsTogether: Bool
    }
    nonisolated(unsafe) private static var known: [Key: (lines: [Line], size: CGSize, isTruncated: Bool)] = [:]

    /// - Parameters:
    ///   - lineHeight: From one baseline to the next.
    ///   - textHeight: Of a single line. The rest of `lineHeight` lies only between lines.
    package init(
        _ runs: [TextRun], width limit: CGFloat, lines maximum: Int? = nil, lineHeight: CGFloat, textHeight: CGFloat,
        ascent: CGFloat, truncation: Truncation = .tail, keepsWordsTogether: Bool = false
    ) {
        self.runs = runs
        // Every change of the app lays all of its texts out again, and most are the same as before.
        let key =
            runs.contains { $0.symbol != nil }
            ? nil
            : Key(
                texts: runs.map(\.text), faces: runs.map(\.face), limit: limit, maximum: maximum,
                truncation: truncation,
                heights: [lineHeight, textHeight, ascent], keepsWordsTogether: keepsWordsTogether)
        if let key, let known = Self.known[key] {
            (lines, size, isTruncated) = known
            return
        }
        defer {
            if let key {
                if Self.known.count > 10_000 { Self.known.removeAll() }
                Self.known[key] = (lines, size, isTruncated)
            }
        }
        var broken = LineBreaker(runs, limit, keepsWordsTogether: keepsWordsTogether).lines
        if let maximum, broken.count > maximum, maximum > 0 {
            isTruncated = true
            let rest = Array(broken[(maximum - 1)...].joined())
            broken = Array(broken.prefix(maximum - 1)) + [Self.shorten(rest, runs, limit, truncation)]
        }
        lines = broken.enumerated().map { i, pieces in
            var x: CGFloat = 0
            var placed: [Piece] = []
            for p in pieces {
                var p = p
                p.x = x
                x += p.width
                placed.append(p)
            }
            // Spaces at the end of a line do not move it when it is centered.
            var width = x
            if let last = placed.last, runs[last.run].symbol == nil, last.text.last == " " {
                let bare = String(LineBreaker.bare(last.text[...]))
                width -= last.width - TextMeasuring.width(bare, runs[last.run].face)
            }
            return Line(pieces: placed, width: width, baseline: ascent + CGFloat(i) * lineHeight)
        }
        // Screens have three pixels per point, so widths round up to a third.
        // Spaces at the end count, unless there is no room for them.
        let widest = lines.map { line in line.pieces.last.map { $0.x + $0.width } ?? 0 }.max() ?? 0
        size = CGSize(
            width: ((widest * 3 - 0.001).rounded(.up) / 3).clamped(to: 0...max(0, limit)),
            height: CGFloat(max(0, lines.count - 1)) * lineHeight + (lines.isEmpty ? 0 : textHeight))
    }

    private static func text(_ line: [Piece]) -> String { line.map(\.text).joined() }

    private static func shorten(_ pieces: [Piece], _ runs: [TextRun], _ limit: CGFloat, _ cut: Truncation) -> [Piece] {
        var pieces = pieces.filter { !$0.text.contains("\n") || runs[$0.run].symbol != nil }
        func width(_ p: [Piece]) -> CGFloat { p.reduce(0) { $0 + $1.width } }
        func setText(_ i: Int, _ text: String) {
            pieces[i].text = text
            pieces[i].width = TextMeasuring.width(text, runs[pieces[i].run].face)
        }
        guard let end = pieces.indices.last else { return [] }
        if cut != .tail, pieces.count == 1 {
            let all = Array(pieces[0].text)
            var (low, high) = (0, all.count)
            while low < high {
                let keep = (low + high + 1) / 2
                let front = cut == .middle ? keep / 2 + keep % 2 : 0
                setText(0, String(all.prefix(front)) + "…" + String(all.suffix(keep - front)))
                if width(pieces) <= limit { low = keep } else { high = keep - 1 }
            }
            let front = cut == .middle ? low / 2 + low % 2 : 0
            setText(0, String(all.prefix(front)) + "…" + String(all.suffix(low - front)))
            return pieces
        }
        var i = end
        while i >= 0 {
            // Nothing of a part stays when those before it fill the line.
            if i > 0, width(Array(pieces[..<i])) > limit {
                pieces.removeLast()
                i -= 1
                continue
            }
            let all = Array(pieces[i].text)
            var (low, high) = (0, all.count)
            func shortened(_ n: Int) -> String {
                String(LineBreaker.bare(String(all.prefix(n))[...])) + "…"
            }
            while low < high {
                let keep = (low + high + 1) / 2
                setText(i, shortened(keep))
                if width(pieces) <= limit { low = keep } else { high = keep - 1 }
            }
            if low > 0 || i == 0 {
                setText(i, shortened(low))
                return pieces
            }
            pieces.removeLast()
            i -= 1
        }
        return pieces
    }

    /// Whether the text fits in this many lines without breaking a line that was whole.
    package static func width(of runs: [TextRun]) -> CGFloat {
        LineBreaker(runs, .infinity).lines.map { $0.reduce(0) { $0 + $1.width } }.max() ?? 0
    }

    /// Moves every line for an alignment of 0 (leading) to 1 (trailing) in a given width.
    package func offset(of line: Line, in width: CGFloat, alignment: CGFloat) -> CGFloat {
        (width - line.width) * alignment
    }
}

/// Finds where lines may end: after spaces and hyphens, and around ideographs.
private struct LineBreaker {
    var lines: [[TextLayout.Piece]] = []

    init(_ runs: [TextRun], _ limit: CGFloat, keepsWordsTogether: Bool = false) {
        var line: [TextLayout.Piece] = []
        var used: CGFloat = 0
        var start = 0
        func endLine() {
            lines.append(line)
            line = []
            used = 0
        }
        func endParagraph() {
            endLine()
            if keepsWordsTogether, lines.count == start + 2 { moveWord(runs, limit) }
            start = lines.count
        }
        func add(_ run: Int, _ text: String, _ width: CGFloat) {
            used += width
            line.append(.init(run: run, text: text, x: 0, width: width))
        }
        for (r, run) in runs.enumerated() {
            if run.symbol != nil {
                if used + run.width > limit + 0.34, !line.isEmpty { endLine() }
                add(r, "\u{FFFC}", run.width)
                continue
            }
            for (i, paragraph) in run.text.split(separator: "\n", omittingEmptySubsequences: false).enumerated() {
                if i > 0 { endParagraph() }
                var rest = paragraph
                let ends = Self.ends(in: rest)
                var next = 0
                // Measuring all that is left for every line would take long in long paragraphs.
                var left: CGFloat = 0
                while !rest.isEmpty {
                    let room = limit - used
                    if left <= room + run.face.size {
                        left = TextMeasuring.width(String(rest), run.face)
                        if left <= room + 0.34 || Self.bareWidth(rest, run.face) <= room + 0.34 {
                            add(r, String(rest), left)
                            break
                        }
                    }
                    let end = Self.cut(rest, ends, &next, room, run.face, isFirst: line.isEmpty)
                    if end > rest.startIndex {
                        let text = String(rest[..<end])
                        let width = TextMeasuring.width(text, run.face)
                        add(r, text, width)
                        left -= width
                        rest = rest[end...]
                    }
                    endLine()
                }
            }
        }
        if !line.isEmpty || !runs.isEmpty { endParagraph() }
    }

    /// A short word does not stand alone on the second of two lines: the one before it comes along.
    /// Specs/Text/Lines.md has the measurements.
    private mutating func moveWord(_ runs: [TextRun], _ limit: CGFloat) {
        let (above, last) = (lines.count - 2, lines.count - 1)
        guard lines[last].count == 1, let word = lines[last].first, let end = lines[above].last,
            runs[word.run].symbol == nil, runs[end.run].symbol == nil, end.text.last == " ", word.text.count <= 10,
            word.width <= limit / 2, word.text.contains(where: { $0.isLetter || $0.isNumber }),
            !word.text.contains(where: { " -\u{A0}".contains($0) }),
            let space = Self.bare(end.text[...]).lastIndex(of: " ")
        else { return }
        let cut = end.text.index(after: space)
        func piece(_ run: Int, _ text: String) -> TextLayout.Piece {
            .init(run: run, text: text, x: 0, width: TextMeasuring.width(text, runs[run].face))
        }
        let moved = String(end.text[cut...])
        let below =
            end.run == word.run ? [piece(word.run, moved + word.text)] : [piece(end.run, moved), word]
        guard below.reduce(0, { $0 + $1.width }) <= limit else { return }
        lines[above][lines[above].count - 1] = piece(end.run, String(end.text[..<cut]))
        lines[last] = below
    }

    /// The width without the spaces at the end.
    private static func bareWidth(_ text: Substring, _ face: FontFace) -> CGFloat {
        TextMeasuring.width(String(bare(text)), face)
    }
    fileprivate static func bare(_ text: Substring) -> Substring {
        let space = UInt8(ascii: " ")
        guard let last = text.utf8.lastIndex(where: { $0 != space }) else { return text.prefix(0) }
        return text[..<text.utf8.index(after: last)]
    }

    /// Everywhere that a line may end, except at the end of the text.
    private static func ends(in text: Substring) -> [Substring.Index] {
        var ends: [Substring.Index] = []
        var before: Character?
        for i in text.indices {
            let c = text[i]
            if let before, mayBreak(after: before, before: c) { ends.append(i) }
            before = c
        }
        return ends
    }

    /// Where the line ends, at one of `ends` from `next` on. A word longer than a whole line breaks anywhere.
    private static func cut(
        _ text: Substring, _ ends: [Substring.Index], _ next: inout Int, _ room: CGFloat, _ face: FontFace,
        isFirst: Bool
    ) -> Substring.Index {
        while next < ends.count, ends[next] <= text.startIndex { next += 1 }
        var best = text.startIndex
        while next < ends.count, bareWidth(text[..<ends[next]], face) <= room + 0.34 {
            best = ends[next]
            next += 1
        }
        if best > text.startIndex || !isFirst { return best }
        let all = Array(text.indices.dropFirst()) + [text.endIndex]
        var (low, high) = (0, all.count - 1)
        while low < high {
            let keep = (low + high + 1) / 2
            if TextMeasuring.width(String(text[..<all[keep]]), face) <= room + 0.34 {
                low = keep
            } else {
                high = keep - 1
            }
        }
        return all[low]
    }

    private static func mayBreak(after a: Character, before b: Character) -> Bool {
        if b == " " { return false }
        if a == " " || a == "\t" { return true }
        if a == "-" || a == "–" || a == "—" || a == "/" { return b.isLetter }
        func isIdeograph(_ c: Character) -> Bool {
            guard let v = c.unicodeScalars.first?.value else { return false }
            return (0x3040...0x30FF).contains(v) || (0x3400...0x9FFF).contains(v) || (0x20000...0x3FFFF).contains(v)
        }
        return (isIdeograph(a) || isIdeograph(b)) && !b.isPunctuation
    }
}

extension CGFloat {
    package func clamped(to range: ClosedRange<CGFloat>) -> CGFloat {
        Swift.min(Swift.max(self, range.lowerBound), range.upperBound)
    }
}

/// Places between characters, for carets and selections. Offsets count UTF-16 units, as browsers do.
extension TextLayout {
    /// Where each line starts and ends.
    private var ranges: [Range<Int>] {
        let source = Array(runs.map(\.text).joined().utf16)
        var at = 0
        return lines.map { line in
            let start = at
            at += line.pieces.reduce(0) { $0 + $1.text.utf16.count }
            defer { if at < source.count, source[at] == 10 { at += 1 } }
            return start..<at
        }
    }
    private func x(_ units: Int, in line: Line) -> CGFloat {
        var rest = units
        for p in line.pieces {
            let all = p.text.utf16
            if rest <= all.count {
                return p.x + TextMeasuring.width(String(decoding: all.prefix(rest), as: UTF16.self), runs[p.run].face)
            }
            rest -= all.count
        }
        return line.width
    }
    package func place(of offset: Int) -> (line: Int, x: CGFloat) {
        let ranges = ranges
        guard let i = ranges.lastIndex(where: { $0.lowerBound <= offset }) else { return (0, 0) }
        return (i, x(min(offset, ranges[i].upperBound) - ranges[i].lowerBound, in: lines[i]))
    }
    /// The parts of lines between two offsets.
    package func parts(of range: Range<Int>) -> [(line: Int, from: CGFloat, to: CGFloat)] {
        zip(ranges, lines).enumerated().compactMap { i, pair in
            let r = pair.0.clamped(to: range)
            if r.isEmpty { return nil }
            return (
                i, x(r.lowerBound - pair.0.lowerBound, in: pair.1), x(r.upperBound - pair.0.lowerBound, in: pair.1)
            )
        }
    }
    package func offset(line: Int, x: CGFloat) -> Int {
        let ranges = ranges
        guard !ranges.isEmpty else { return 0 }
        let i = min(max(0, line), ranges.count - 1)
        let text = String(lines[i].pieces.flatMap(\.text))
        var (best, near, units) = (0, CGFloat.infinity, 0)
        for c in [""] + text.map(String.init) {
            units += c.utf16.count
            let d = abs(self.x(units, in: lines[i]) - x)
            if d < near { (best, near) = (units, d) }
        }
        return ranges[i].lowerBound + best
    }
}
