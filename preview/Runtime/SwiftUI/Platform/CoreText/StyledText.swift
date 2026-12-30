/// One stretch of an attributed string and how to draw it.
struct StyledRun {
    var text: TextRun, font: UIFont, color: RGBA?, background: RGBA?
    var strokeWidth: CGFloat = 0, baselineOffset: CGFloat = 0
    /// In UTF-16 units of the whole string.
    var range: NSRange
    var attributes: [NSAttributedString.Key: Any]

    /// Nil takes the color of whoever draws.
    private static func color(_ value: Any?) -> RGBA? {
        if let color = value as? UIColor { return color.cgColor.rgba }
        return (value as? CGColor)?.rgba
    }
    static func all(_ string: NSAttributedString) -> [StyledRun] {
        var runs: [StyledRun] = []
        var at = 0
        while at < string.length {
            var range = NSRange()
            let attributes = string.attributes(at: at, effectiveRange: &range)
            range = NSRange(location: at, length: max(1, range.location + range.length - at))
            // Without a font both UIKit and Core Text take this one.
            let font = attributes[.font] as? UIFont ?? UIFont(name: "Helvetica", size: 12) ?? .systemFont(ofSize: 12)
            var face = font.face
            face.tracking = CGFloat(((attributes[.kern] ?? attributes[.tracking]) as? NSNumber)?.doubleValue ?? 0)
            if face.tracking == 0, let kern = attributes[.kern] as? CGFloat { face.tracking = kern }
            var text = TextRun((string.string as NSString).substring(with: range), face)
            func isOn(_ key: NSAttributedString.Key) -> Bool {
                (attributes[key] as? Int ?? (attributes[key] as? NSNumber)?.intValue ?? 0) != 0
            }
            text.isUnderlined = isOn(.underlineStyle)
            text.isStruck = isOn(.strikethroughStyle)
            runs.append(
                StyledRun(
                    text: text, font: font,
                    color: color(attributes[.foregroundColor])
                        ?? color(attributes[NSAttributedString.Key("CTForegroundColor")]),
                    background: color(attributes[.backgroundColor]),
                    strokeWidth: attributes[.strokeWidth] as? CGFloat ?? 0,
                    baselineOffset: attributes[.baselineOffset] as? CGFloat ?? 0, range: range,
                    attributes: attributes))
            at = range.location + range.length
        }
        return runs
    }
    var paragraph: NSParagraphStyle.Values {
        (attributes[.paragraphStyle] as? NSParagraphStyle)?.values ?? .init()
    }
}

/// A line of an attributed string, which Core Text calls `CTLine`.
public final class CTLine: Hashable, @unchecked Sendable {
    struct Piece { var run: Int, text: String, x: CGFloat, width: CGFloat, start: Int }
    let runs: [StyledRun], pieces: [Piece], range: NSRange
    /// Of the line, or of what stands before it if the line is empty.
    let ascent: CGFloat, descent: CGFloat, leading: CGFloat
    init(_ runs: [StyledRun], _ pieces: [Piece], _ range: NSRange) {
        self.runs = runs
        self.pieces = pieces
        self.range = range
        var fonts = pieces.map { runs[$0.run].font }
        if fonts.isEmpty { fonts = runs.filter { $0.range.location <= range.location }.suffix(1).map(\.font) }
        ascent = fonts.map { $0.metrics.ascent * $0.pointSize }.max() ?? 0
        descent = fonts.map { -$0.descender }.max() ?? 0
        leading = fonts.map(\.leading).max() ?? 0
    }
    public static func == (a: CTLine, b: CTLine) -> Bool { a === b }
    public func hash(into h: inout Hasher) { h.combine(ObjectIdentifier(self)) }

    var width: CGFloat { pieces.last.map { $0.x + $0.width } ?? 0 }
    var trailing: CGFloat {
        guard let last = pieces.last else { return 0 }
        let bare = String(last.text.reversed().drop { $0.isWhitespace }.reversed())
        return last.width - TextMeasuring.width(bare, runs[last.run].text.face)
    }
    var paragraph: NSParagraphStyle.Values {
        (pieces.first.map { runs[$0.run] } ?? runs.last { $0.range.location <= range.location })?.paragraph ?? .init()
    }

    /// The whole string in one line.
    static func one(_ string: NSAttributedString) -> CTLine {
        let runs = StyledRun.all(string)
        var (x, pieces): (CGFloat, [Piece]) = (0, [])
        for (i, run) in runs.enumerated() {
            let width = TextMeasuring.width(run.text.text, run.text.face)
            pieces.append(Piece(run: i, text: run.text.text, x: x, width: width, start: run.range.location))
            x += width
        }
        return CTLine(runs, pieces, NSRange(location: 0, length: string.length))
    }

    func offset(of index: Int) -> CGFloat {
        for piece in pieces where index <= piece.start + piece.text.utf16.count {
            let before = String(decoding: piece.text.utf16.prefix(max(0, index - piece.start)), as: UTF16.self)
            return piece.x + TextMeasuring.width(before, runs[piece.run].text.face)
        }
        return width
    }
    /// The nearest place between two letters.
    func index(at x: CGFloat) -> Int {
        var (best, near) = (range.location, abs(x))
        for piece in pieces {
            var at = piece.start
            for letter in piece.text {
                at += letter.utf16.count
                let distance = abs(offset(of: at) - x)
                if distance < near { (best, near) = (at, distance) }
            }
        }
        return best
    }
    /// Around the ink, from the start of the baseline. The y axis points up.
    var ink: CGRect {
        pieces.reduce(CGRect.null) { box, piece in
            let run = runs[piece.run]
            let answer = Host.ask("inkBox", run.text.face.request + "\n" + piece.text) ?? ""
            let parts = answer.split(separator: "\t").compactMap { Double($0) }
            guard parts.count == 4 else { return box }
            return box.union(
                CGRect(
                    x: piece.x - parts[0], y: -parts[3] + run.baselineOffset, width: parts[0] + parts[2],
                    height: parts[1] + parts[3]))
        }
    }

    func truncated(to limit: CGFloat, _ cut: TextLayout.Truncation) -> CTLine {
        guard width - trailing > limit else { return self }
        let short = TextLayout(
            runs.map(\.text), width: limit, lines: 1, lineHeight: 0, textHeight: 0, ascent: 0, truncation: cut)
        let pieces = (short.lines.first?.pieces ?? []).map {
            Piece(run: $0.run, text: $0.text, x: $0.x, width: $0.width, start: runs[$0.run].range.location)
        }
        return CTLine(runs, pieces, range)
    }

    /// - Parameter isUp: Whether the y axis points up, as it does in Core Text, and not down as in UIKit.
    func draw(in context: CGContext, at p: CGPoint, isUp: Bool, only: Int? = nil) {
        let up: CGFloat = isUp ? 1 : -1
        for piece in pieces where only == nil || only == piece.run {
            let run = runs[piece.run]
            let color = run.color ?? (isUp ? context.fillColor : .black)
            let start = CGPoint(x: p.x + piece.x, y: p.y + run.baselineOffset * up)
            func fill(_ color: RGBA, from bottom: CGFloat, height: CGFloat) {
                let y = isUp ? start.y + bottom : start.y - bottom - height
                context.saveGState()
                context.setFillColor(CGColor(color))
                context.fill(CGRect(x: start.x, y: y, width: piece.width, height: height))
                context.restoreGState()
            }
            if let back = run.background { fill(back, from: -descent, height: ascent + descent) }
            for (text, x) in TextMeasuring.pieces(piece.text, run.text.face) {
                context.draw(text, run.text.face, .color(color), at: CGPoint(x: start.x + x, y: start.y), isUp: isUp)
            }
            let size = run.font.pointSize
            if run.text.isUnderlined { fill(color, from: -0.13 * size, height: max(0.5, size / 17)) }
            if run.text.isStruck { fill(color, from: 0.25 * size, height: max(0.5, size / 17)) }
        }
    }
}

/// An attributed string broken into lines.
struct StyledLayout {
    /// Baselines count from the top.
    var lines: [(line: CTLine, x: CGFloat, baseline: CGFloat)] = []
    /// Where each line would end if it were the last.
    var bottoms: [CGFloat] = []
    private var tops: [CGFloat] = []

    /// - Parameters:
    ///   - isRounded: Core Text makes lines whole points high, and UIKit does not.
    ///   - endsWithLine: Whether a line break at the end starts a line, as it does where someone types.
    init(
        _ string: NSAttributedString, width: CGFloat, isRounded: Bool, from start: Int = 0, endsWithLine: Bool = false
    ) {
        let runs = StyledRun.all(string)
        let source = Array(string.string.utf16)
        var y = CGFloat(0)
        func round(_ n: CGFloat) -> CGFloat { isRounded ? n.rounded() : n }
        /// The lines that a part of the string takes.
        func wrap(_ part: Range<Int>, _ limit: CGFloat, atMost most: Int? = nil) -> [CTLine] {
            // Text views do this for every paragraph and every key.
            let first = runs.firstIndex { $0.range.location + $0.range.length > part.lowerBound } ?? runs.count
            let texts = runs[first...].prefix { $0.range.location < part.upperBound }.map { run in
                var text = run.text
                let own = (run.range.location..<run.range.location + run.range.length).clamped(to: part)
                text.text = String(decoding: source[own], as: UTF16.self)
                return text
            }
            var at = part.lowerBound
            return TextLayout(texts, width: limit, lineHeight: 0, textHeight: 0, ascent: 0).lines.prefix(most ?? .max)
                .map {
                    let begin = at
                    let pieces = $0.pieces.map { piece in
                        defer { at += piece.text.utf16.count }
                        return CTLine.Piece(
                            run: first + piece.run, text: piece.text, x: piece.x, width: piece.width, start: at)
                    }
                    return CTLine(runs, pieces, NSRange(location: begin, length: at - begin))
                }
        }
        var begin = start
        while begin < source.count || (endsWithLine && begin == source.count) {
            let end = source[begin...].firstIndex(of: 10) ?? source.count
            let isFirst = begin == 0 || source[begin - 1] == 10
            let style = CTLine(runs, [], NSRange(location: begin, length: 0)).paragraph
            let room = width + min(0, style.tailIndent)
            var made: [CTLine] = []
            if begin == end {
                made = [CTLine(runs, [], NSRange(location: begin, length: 0))]
            } else if isFirst, style.firstLineHeadIndent != style.headIndent {
                made = wrap(begin..<end, room - style.firstLineHeadIndent, atMost: 1)
                let next = made.last.map { $0.range.location + $0.range.length } ?? end
                if next < end { made += wrap(next..<end, room - style.headIndent) }
            } else {
                made = wrap(begin..<end, room - style.headIndent)
            }
            let cuts: [NSLineBreakMode: TextLayout.Truncation] = [
                .byTruncatingTail: .tail, .byTruncatingHead: .head, .byTruncatingMiddle: .middle,
            ]
            if made.count > 1, let cut = cuts[style.lineBreakMode] {
                let whole = NSRange(location: begin, length: end - begin)
                let line = CTLine.one(string.attributedSubstring(from: whole))
                made = [line.truncated(to: room - (isFirst ? style.firstLineHeadIndent : style.headIndent), cut)]
            }
            for (i, line) in made.enumerated() {
                let isLast = i == made.count - 1
                add(
                    isLast && end < source.count
                        ? CTLine(
                            line.runs, line.pieces,
                            NSRange(location: line.range.location, length: line.range.length + 1))
                        : line, style, indent: isFirst && i == 0 ? style.firstLineHeadIndent : style.headIndent)
                if isLast, end < source.count { y += style.paragraphSpacing }
            }
            begin = end + 1
        }

        func add(_ line: CTLine, _ style: NSParagraphStyle.Values, indent: CGFloat) {
            let (ascent, descent) = (round(line.ascent), round(line.descent))
            let natural = ascent + descent + round(line.leading)
            let multiplied = natural * (style.lineHeightMultiple > 0 ? style.lineHeightMultiple : 1)
            let most = style.maximumLineHeight > 0 ? style.maximumLineHeight : .infinity
            let height = max(style.minimumLineHeight, min(multiplied, most))
            // Core Text puts what a limit adds or takes on both sides, and UIKit all of it above.
            let limited = height - multiplied
            let baseline = y + multiplied - natural + (isRounded ? (limited / 2).rounded(.down) : limited) + ascent
            let shares: [NSTextAlignment: CGFloat] = [.center: 0.5, .right: 1]
            // Text without a limit starts where it is.
            let share = width.isFinite ? shares[style.alignment] ?? 0 : 0
            let room = share == 0 ? 0 : width + min(0, style.tailIndent) - indent - (line.width - line.trailing)
            lines.append((line, indent + room * share, baseline))
            tops.append(y)
            bottoms.append(baseline + line.descent)
            y += height + style.lineSpacing
        }
    }
    /// The same text for a field that someone types into.
    func written(width: CGFloat) -> WrittenText {
        let runs = (lines.first?.line.runs ?? []).map {
            var run = $0.text
            (run.fill, run.background, run.raise) = ($0.color.map { .color($0) }, $0.background, $0.baselineOffset)
            return run
        }
        var layout = TextLayout([], width: width, lineHeight: 0, textHeight: 0, ascent: 0)
        layout.runs = runs
        layout.lines = lines.map { line, x, baseline in
            let pieces = line.pieces.map {
                TextLayout.Piece(run: $0.run, text: $0.text, x: x + $0.x, width: $0.width)
            }
            return TextLayout.Line(pieces: pieces, width: x + line.width, baseline: baseline)
        }
        return WrittenText(
            layout, rows: zip(tops, bottoms).map { .init(top: $0, height: $1 - $0) }, width: width)
    }
    func draw(in context: CGContext, at p: CGPoint) {
        for (line, x, baseline) in lines {
            line.draw(in: context, at: CGPoint(x: p.x + x, y: p.y + baseline), isUp: false)
        }
    }
}
