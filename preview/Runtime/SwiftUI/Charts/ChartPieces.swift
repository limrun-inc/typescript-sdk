/// The shapes of a chart, with their places as parts of the plot. Everything about their size in points waits for layout.
@MainActor struct ChartPieces {
    struct Ends { var from: Double, to: Double, isOuter = true }
    struct Piece {
        let mark: _ChartMark, id: AnyHashable
        var x: Ends?, y: Ends?
        /// The place in a group of marks at the same value, and how many there are.
        var place = 0, places = 1
        /// The points of a line or area, from one side to the other; `y` is where each one starts and ends.
        var points: [(x: Double, y: Ends)] = []
    }
    var pieces: [Piece] = []
    var x: ChartScale?, y: ChartScale?
    var styles: [(name: String, value: _Plotted)] = [], symbols: [String] = []
    /// Bars that lie on their side go along x.
    private(set) var isSideways = false

    init(_ marks: [_ChartMark], _ options: ChartOptions) {
        var seenStyles = Set<String>()
        var seenSymbols = Set<String>()
        var groups: [String] = []
        for mark in marks {
            if let key = mark.styleKey?.value, seenStyles.insert(key.name).inserted { styles.append((key.name, key)) }
            if let key = mark.symbolKey?.value.name, seenSymbols.insert(key).inserted { symbols.append(key) }
            if let key = mark.positionKey?.value.name, !groups.contains(key) { groups.append(key) }
        }
        if let names = options.colorNames {
            styles.sort { (names.firstIndex(of: $0.name) ?? .max) < (names.firstIndex(of: $1.name) ?? .max) }
        }
        let bars = marks.filter { $0.kind == .bar }
        isSideways = bars.contains { bar in
            guard let x = bar.x.value ?? bar.x.start else { return false }
            guard let y = bar.y.value else { return bar.y.start == nil }
            if bar.x.value == nil { return true }
            if case .number = x.value, x.unit == nil, bar.y.start == nil {
                if case .number = y.value { return false }
                return true
            }
            return false
        }

        // Marks at the same value stack: first how much there is in all, for those that show parts of it.
        var stacks: [String: (up: Double, down: Double)] = [:]
        var totals: [String: Double] = [:]
        var ends: [Ends?] = []
        var isNormalized = false
        func stack(_ mark: _ChartMark) -> (key: String, amount: Double)? {
            guard mark.kind == .bar || mark.kind == .area, let method = mark.stacking, method != .unstacked,
                let amount = (isSideways ? mark.x : mark.y).value?.value.number
            else { return nil }
            let at = (isSideways ? mark.y : mark.x).value?.value.name ?? ""
            let when = (isSideways ? mark.y : mark.x).value?.interval?.lowerBound.description ?? at
            return ("\(mark.kind) \(when) \(mark.positionKey?.value.name ?? "")", amount)
        }
        for mark in marks { if let (key, amount) = stack(mark) { totals[key, default: 0] += abs(amount) } }
        for mark in marks {
            guard let (key, amount) = stack(mark) else {
                ends.append(nil)
                continue
            }
            var (up, down) = stacks[key] ?? (0, 0)
            let total = totals[key] ?? 1
            let scale = mark.stacking == .normalized ? 100 / max(total, 1e-12) : 1
            let shift = mark.stacking == .center ? -total / 2 : 0
            isNormalized = isNormalized || mark.stacking == .normalized
            if amount >= 0 {
                ends.append(Ends(from: up * scale + shift, to: (up + amount) * scale + shift))
                up += amount
            } else {
                ends.append(Ends(from: down * scale + shift, to: (down + amount) * scale + shift))
                down += amount
            }
            stacks[key] = (up, down)
        }
        // Only the last bar of a stack has round corners.
        var last = Set<String>()
        for i in ends.indices.reversed() {
            guard let end = ends[i], let key = stack(marks[i])?.key else { continue }
            ends[i]?.isOuter = last.insert("\(key) \(end.to < end.from)").inserted
        }

        let along = ends.compactMap { $0 }.flatMap { [$0.from, $0.to] }
        let others = marks.indices.filter { ends[$0] == nil || !isNormalized }.map { marks[$0] }
        let across = marks.flatMap { (isSideways ? $0.y : $0.x).all }
        let amounts =
            isNormalized
            ? [ChartValue(label: "", value: .number(0), isWhole: true)]
                + others.flatMap { (isSideways ? $0.x : $0.y).all }
            : marks.flatMap { (isSideways ? $0.x : $0.y).all }
        x = ChartScale(
            isSideways ? amounts : across, extra: isSideways ? along : [], given: options.x.domain,
            count: options.x.count)
        y = ChartScale(
            isSideways ? across : amounts, extra: isSideways ? [] : along, given: options.y.domain,
            count: options.y.count)

        func span(_ span: _ChartMark.Span, _ scale: ChartScale?, _ stacked: Ends?, isAmount: Bool) -> Ends? {
            guard let scale else { return nil }
            if let stacked {
                return Ends(
                    from: scale.part(of: stacked.from), to: scale.part(of: stacked.to), isOuter: stacked.isOuter)
            }
            if let start = span.start, let end = span.end, let from = scale.part(of: start),
                let to = scale.part(of: end)
            {
                return Ends(from: from, to: to)
            }
            guard let value = span.value, let part = scale.part(of: value) else { return nil }
            if isAmount { return Ends(from: scale.part(of: min(max(0, scale.low), scale.high)), to: part) }
            if let all = value.interval {
                return Ends(from: scale.part(of: all.lowerBound), to: scale.part(of: all.upperBound))
            }
            return Ends(from: part - scale.band / 2, to: part + scale.band / 2)
        }
        var lines: [String: Int] = [:]
        for (i, mark) in marks.enumerated() {
            let isBar = mark.kind == .bar
            var piece = Piece(mark: mark, id: AnyHashable("\(mark.kind) \(i)"))
            if !mark.id.isEmpty { piece = Piece(mark: mark, id: AnyHashable([AnyHashable(mark.kind)] + mark.id)) }
            piece.x = span(mark.x, x, isSideways ? ends[i] : nil, isAmount: isBar && isSideways)
            piece.y = span(
                mark.y, y, isSideways ? nil : ends[i], isAmount: (isBar && !isSideways) || mark.kind == .area)
            if let key = mark.positionKey?.value.name {
                (piece.place, piece.places) = (groups.firstIndex(of: key) ?? 0, groups.count)
            }
            guard mark.kind == .line || mark.kind == .area else {
                pieces.append(piece)
                continue
            }
            guard let across = piece.x, let up = piece.y else { continue }
            let middle = Ends(from: (up.from + up.to) / 2, to: (up.from + up.to) / 2)
            let point = (x: (across.from + across.to) / 2, y: mark.kind == .line ? middle : up)
            let series = [mark.styleKey, mark.symbolKey, mark.series].map { $0?.value.name ?? "" }.joined(
                separator: "\u{1}")
            let depth = mark.id.count
            let key = "\(mark.kind) \(depth) \(series)"
            if let line = lines[key] {
                pieces[line].points.append(point)
            } else {
                lines[key] = pieces.count
                piece = Piece(mark: mark, id: AnyHashable(key), points: [point])
                pieces.append(piece)
            }
        }
        pieces = pieces.enumerated().sorted {
            ($0.element.mark.zIndex, $0.offset) < ($1.element.mark.zIndex, $1.offset)
        }
        .map(\.element)
    }
}
