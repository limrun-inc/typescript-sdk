final class TextElement: LayoutElement {
    override func edge(_ top: Bool) -> EdgeKind { .text(font.size, leading: font.leading) }
    private var runs: [TextRun] = [], font: Font, paint: Paint
    let plain: String
    private var scale: CGFloat = 1, shown: TextLayout?
    /// Shows texts whose letters roll when they change.
    private var rolling: RollingText?

    init(_ c: _BuildContext, _ t: Text, slot: Int = 0) {
        let e = c.env
        let segs = t.segs(e.f.locale)
        var base = e.resolvedFont
        let only = segs.count == 1 ? segs[0] : nil
        // Parts that all have the same font, as after `Text("\(n) nights").font(.footnote)`, set the line height.
        let shared = segs.allSatisfy { $0.font == segs.first?.font } ? segs.first?.font : nil
        if let f = shared {
            var x = f.at(e.dynamicTypeSize)
            if let w = e.f.weight, !f.weightSet { x.set(w) }
            base = x
        }
        font = base
        paint = ForegroundStyle().paint(e)
        if let c = only?.color { paint = c.paint(e) }
        let words = markdown(segs)
        plain = words.words(e.f.locale)
        super.init(c, slot)
        var live = false
        for s in words {
            if case .date(_, let st) = s.k, st.live { live = true }
            add(s, only != nil)
        }
        if case .numeric(let countsDown) = e.f.contentTransition.kind {
            rolling = c.slot(100 + slot, RollingText()).v
            rolling?.countsDown = countsDown
        } else if case .value(let value) = e.f.contentTransition.kind {
            rolling = c.slot(100 + slot, RollingText()).v
            let last = c.slot(200 + slot, value)
            if last.v != value { rolling?.countsDown = value < last.v }
            last.v = value
        }
        if live {
            Task {
                try? await Task.sleep(for: .seconds(1))
                _invalidate()
            }
        }
    }
    /// Looks like the text of a selected row in a sidebar.
    func standOut(onTint: Bool) {
        if onTint { paint = .color(Color.white.rgba(env)) }
        for i in runs.indices { runs[i].face.weight = max(runs[i].face.weight, 500) }
    }
    private func add(_ s: Text.Seg, _ only: Bool) {
        var f = only ? font : s.font?.at(env.dynamicTypeSize) ?? font
        if let w = s.weight { f.set(w) }
        if s.italic { f.it = true }
        if s.mono { f.mono = true }
        if s.code { f.d = .monospaced }
        if let d = s.design { f.d = d }
        var run: TextRun
        switch s.k {
        case .plain(let t): run = TextRun(cased(t), f.face)
        case .date(let d, let k): run = TextRun(cased(k.text(d, env.f.locale)), f.face)
        case .value, .phrase: return  // Text.segs put words in their place
        case .image(let i):
            guard let r = i.run(env, f) else { return }
            run = r
        }
        run.face.tracking = s.tracking ?? env.f.tracking
        if !only, let c = s.color { run.fill = c.paint(env).fill }
        run.isUnderlined = s.underline || env.f.underline
        run.isStruck = s.strike || env.f.strike
        run.raise = s.baseline
        run.background = s.bg?.rgba(env)
        if let l = s.link {
            run.fill = .color(Color.accentColor.rgba(env))
            run.link = l.absoluteString
        }
        for part in run.split {
            // Letters space themselves by what is next to them, so parts that look alike must become one.
            // Pictures stay apart from letters, which take the text's color.
            if var last = runs.last, last.symbol == nil, part.symbol == nil, last.isPicture == part.isPicture {
                last.text = part.text
                if last == part {
                    runs[runs.count - 1].text += part.text
                    continue
                }
            }
            runs.append(part)
        }
    }
    private func cased(_ t: String) -> String {
        guard let k = env.f.textCase else { return t }
        return k == .uppercase ? t.uppercased() : t.lowercased()
    }

    /// For labels whose container knows only after they were built which one is selected.
    func setWeight(_ weight: Font.Weight) {
        font.w = weight
        for i in runs.indices { runs[i].face.weight = font.face.weight }
    }

    /// How wide the text would be on one line in another weight.
    func width(_ weight: Font.Weight) -> CGFloat {
        var (runs, font) = (runs, font)
        font.w = weight
        for i in runs.indices { runs[i].face.weight = font.face.weight }
        return TextLayout.width(of: runs)
    }

    // MARK: Size

    private func third(_ v: CGFloat) -> CGFloat { (v * 3 - 0.001).rounded(.up) / 3 }
    private var height: CGFloat { font.height }
    private var line: CGFloat {
        switch env.f.lineHeight?.kind {
        case .exact(let points): points
        case .multiple(let factor): font.size * factor
        case .leading(let extra): font.size + extra
        case nil: env.f.lineSpacing > 0 ? max(font.line, height + env.f.lineSpacing) : font.line
        }
    }
    private func lay(_ width: CGFloat, _ lines: Int? = nil) -> TextLayout {
        TextLayout(
            runs, width: width, lines: lines, lineHeight: line, textHeight: height, ascent: font.ascent,
            truncation: env.f.truncation == .head ? .head : env.f.truncation == .middle ? .middle : .tail,
            keepsWordsTogether: true)
    }
    override func compute(_ p: Proposal) -> CGSize { fit(p).0 }
    /// For a field that shows this while it is empty.
    func asHint(width: CGFloat, lines: Int?) -> (contents: TextContents, height: CGFloat) {
        let layout = lay(max(1, width), lines)
        let contents = TextContents(layout, fill: paint.fill, alignment: env.f.align.fraction)
        return (contents, CGFloat(max(1, layout.lines.count)) * line)
    }

    /// The size, how much the text shrinks, and its lines.
    private func fit(_ p: Proposal) -> (CGSize, CGFloat, TextLayout) {
        let limit = env.f.lineLimit
        let ideal = lay(.infinity)
        if runs.isEmpty || (plain.isEmpty && runs.allSatisfy { $0.symbol == nil }) {
            return (CGSize(width: 0, height: height), 1, ideal)
        }
        let room = p.width ?? .infinity
        let width = ideal.lines.map(\.width).max() ?? 0
        var layout = ideal
        var size = ideal.size
        if width > room + 0.34 {
            if limit == 1 || env.f.minScale < 1 {
                let scale = max(env.f.minScale, room / width)
                let isWhole = scale * width <= room + 0.5
                if limit == 1 || isWhole {
                    let cut = !isWhole || (limit == 1 && ideal.lines.count > 1)
                    return (
                        CGSize(width: min(room, third(width * scale)), height: cut ? height : ideal.size.height), scale,
                        cut ? lay(room / scale, 1) : ideal
                    )
                }
            }
            layout = lay(max(1, room))
            size = CGSize(width: min(room, layout.size.width), height: layout.size.height)
        }
        var most = limit
        if let tall = p.height, size.height > tall + 0.5 {
            most = min(most ?? .max, max(1, Int(((tall + line - height) / line + 0.02).rounded(.down))))
        }
        if let most, layout.lines.count > most {
            layout = lay(room.isFinite ? max(1, room) : 1e6, most)
            size.height = layout.size.height
        }
        if env.f.reserveLines, let limit {
            size.height = max(size.height, CGFloat(limit - 1) * line + height)
        }
        return (size, 1, layout)
    }
    override func arrange(_ p: Proposal) { (_, scale, shown) = fit(p) }
    override func passedV(_ a: VerticalAlignment, _ s: CGSize) -> CGFloat? {
        guard a.isBaseline else { return nil }
        let base = font.ascent
        return a == .firstTextBaseline ? base : s.height - height + base
    }

    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        if env.f.redacted.contains(.placeholder) {
            box(d, o, .fill(.rounded(4), .color(Color.fill.rgba(env))))
            return
        }
        guard let shown else { return }
        let contents = TextContents(shown, fill: paint.fill, alignment: env.f.align.fraction, scale: scale)
        if let rolling {
            rolling.text = contents
            box(d, o).component = rolling
            return
        }
        let n = box(d, o, .text(contents))
        if let link = runs.first(where: { $0.link != nil })?.link {
            n.recognizers = [.tap { [open = env.openURL] in URL(string: link).map { open($0) } }]
        }
    }
}
