/// The labels and lines of the axes of a chart.
@MainActor struct ChartSides {
    struct Label: Identifiable {
        let id: AnyHashable, part: ChartPart, view: AnyView
        /// The names of bars that lie on their side are on the lines between them, inside the plot.
        var isInPlot = false
    }
    struct Line: Identifiable {
        let id: AnyHashable, isUp: Bool, at: Double
        /// The part in the plot, and how far it goes on below it.
        var isInside = false, tick: CGFloat = 0
        let stroke: StrokeStyle, style: AnyShapeStyle
    }
    private(set) var all: [Label] = [], lines: [Line] = []

    init(x: ChartOptions.Side, y: ChartOptions.Side, pieces: ChartPieces) {
        for (isX, side, scale) in [(true, x, pieces.x), (false, y, pieces.y)] {
            guard !side.isHidden, let scale else { continue }
            for (i, axis) in (side.axes ?? [_Axis()]).enumerated() { add(axis, i, isX, scale) }
        }
    }

    private mutating func add(_ axis: _Axis, _ index: Int, _ isX: Bool, _ scale: ChartScale) {
        let ticks: [_Plotted] =
            switch axis.values.kind {
            case .automatic(let count): scale.ticks(count: count)
            case .step(let step): scale.ticks(every: step)
            case .dates(let unit, let count): scale.ticks(every: unit, count: count)
            case .given(let values): values
            }
        let names = scale.names != nil
        // Names have a line on each side of their room, so there is one line more than there are names.
        func line(_ part: _AxisPart, _ i: Int, _ at: Double, isTick: Bool, _ length: CGFloat) {
            let stroke = part.stroke ?? axis.stroke ?? StrokeStyle(lineWidth: 0.5, dash: isX ? [2, 2] : [])
            let id = AnyHashable([AnyHashable(isX), AnyHashable(index), AnyHashable(i), AnyHashable(isTick)])
            lines.append(
                Line(
                    id: id, isUp: isX, at: isX || names ? at : 1 - at, isInside: !isTick, tick: length, stroke: stroke,
                    style: part.style ?? AnyShapeStyle(.separator)))
        }
        for (i, tick) in ticks.enumerated() {
            guard let middle = scale.part(of: tick), middle > -1e-6, middle < 1 + 1e-6 else { continue }
            let value = AxisValue(index: i, count: ticks.count, value: tick)
            let parts =
                axis.parts?(value) ?? AxisGridLine()._parts + (isX ? AxisTick()._parts : []) + AxisValueLabel()._parts
            let start = middle - scale.band / 2
            let next = i + 1 < ticks.count ? scale.part(of: ticks[i + 1]) : nil
            for part in parts {
                let isCentered = part.isCentered ?? false
                switch part.kind {
                case .line, .tick:
                    var (isTick, length) = (false, CGFloat.zero)
                    if case .tick(let own) = part.kind { (isTick, length) = (true, own ?? 18) }
                    // The y axis has no room for ticks.
                    if isTick, !isX { continue }
                    let isBetween = names && part.isCentered != false
                    line(part, i, isBetween ? start : middle, isTick: isTick, length)
                    if isBetween, i == ticks.count - 1 { line(part, i + 1, start + scale.band, isTick: isTick, length) }
                case .label(let content, let text):
                    let view = content ?? AnyView(Text(verbatim: text(tick) ?? scale.text(tick)))
                    let place: ChartPart
                    var isInPlot = false
                    if isX {
                        // At the very end there is no room for a label.
                        if !names, content == nil, middle > 1 - 1e-6, !isCentered { continue }
                        let end: Double? = names ? start + scale.band : isCentered ? next ?? 1 : nil
                        place = .xLabel(from: names ? start : middle, to: end, isAtTop: axis.position.kind == .top)
                    } else {
                        isInPlot = names && axis.position.kind == .automatic
                        let kind = axis.position.kind == .automatic && !names ? .trailing : axis.position.kind
                        place = .yLabel(names ? (isInPlot ? start : middle) : 1 - middle, kind)
                    }
                    let id = AnyHashable([AnyHashable(isX), AnyHashable(index), AnyHashable(tick)])
                    all.append(
                        Label(
                            id: id, part: place,
                            view: AnyView(
                                view.font(part.font ?? .caption2)
                                    .foregroundStyle(part.style ?? AnyShapeStyle(.secondary))
                                    .offset(x: part.offset.width, y: part.offset.height)),
                            isInPlot: isInPlot))
                }
            }
        }
    }
}

/// The lines behind the marks. Those that go up also go on between the labels.
struct ChartGrid: View {
    let lines: [ChartSides.Line], size: CGSize
    var body: some View {
        ForEach(lines) { line in
            Path { path in
                if line.isUp {
                    let x = CGFloat(line.at) * size.width
                    path.move(to: CGPoint(x: x, y: line.isInside ? 0 : size.height))
                    path.addLine(to: CGPoint(x: x, y: size.height + line.tick))
                } else {
                    let y = CGFloat(line.at) * size.height
                    path.move(to: CGPoint(x: 0, y: y))
                    path.addLine(to: CGPoint(x: size.width, y: y))
                }
            }
            .stroke(line.style, style: line.stroke)
        }
    }
}
