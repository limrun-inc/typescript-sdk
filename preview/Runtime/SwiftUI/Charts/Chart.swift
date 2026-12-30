/// Swift Charts. Specs/Drawing/Charts.md has the measurements.
public struct Chart<Content: ChartContent>: View {
    let marks: [_ChartMark]
    @Environment(\.chart) private var options
    /// Kept so that what the app draws over the chart can ask where things are.
    @State private var plot = ChartProxy.Plot()

    public init(@ChartContentBuilder content: () -> Content) { marks = content()._chartMarks }
    public init<Data: RandomAccessCollection, ID: Hashable, C: ChartContent>(
        _ data: Data, id: KeyPath<Data.Element, ID>, @ChartContentBuilder content: @escaping (Data.Element) -> C
    ) where Content == ForEach<Data, ID, C> { marks = ForEach(data, id: id, content: content)._chartMarks }
    public init<Data: RandomAccessCollection, C: ChartContent>(
        _ data: Data, @ChartContentBuilder content: @escaping (Data.Element) -> C
    ) where Data.Element: Identifiable, Content == ForEach<Data, Data.Element.ID, C> {
        marks = ForEach(data, content: content)._chartMarks
    }

    public var body: some View {
        let pieces = ChartPieces(marks, options)
        let isRound = marks.contains { $0.kind == .sector }
        let look = ChartLook(pieces: pieces, options: options)
        let sides = isRound ? [] : ChartSides(x: options.x, y: options.y, pieces: pieces).all
        let proxy = ChartProxy(plot: plot)
        (plot.x, plot.y) = (pieces.x, pieces.y)
        return ChartLayout(legendSpacing: options.legendSpacing) {
            if let background = options.background {
                background(proxy).layoutValue(key: ChartPartKey.self, value: .whole)
            }
            plotView(pieces, look, sides).layoutValue(key: ChartPartKey.self, value: .plot)
            ForEach(sides) { label in
                label.view.lineLimit(1)
                    .layoutValue(key: ChartPartKey.self, value: label.part)
            }
            if !options.x.isHidden, let title = options.x.title {
                title.font(.caption2).foregroundStyle(.secondary)
                    .layoutValue(
                        key: ChartPartKey.self,
                        value: .title(isX: true, options.x.titlePosition, options.x.titleAlignment.horizontal))
            }
            if !options.y.isHidden, let title = options.y.title {
                title.font(.caption2).foregroundStyle(.secondary)
                    .layoutValue(
                        key: ChartPartKey.self,
                        value: .title(isX: false, options.y.titlePosition, options.y.titleAlignment.horizontal))
            }
            if !options.legendIsHidden {
                if let legend = options.legend {
                    legend.layoutValue(key: ChartPartKey.self, value: .legend(options.legendPosition))
                } else if !look.legend.isEmpty {
                    ChartLegend(entries: look.legend, isColumn: options.legendPosition.x != 0)
                        .layoutValue(key: ChartPartKey.self, value: .legend(options.legendPosition))
                }
            }
            if let overlay = options.overlay { overlay(proxy).layoutValue(key: ChartPartKey.self, value: .whole) }
        }
        // A chart in a chart, such as one in an annotation, starts afresh.
        .environment(\.chart, ChartOptions())
    }

    private func plotView(_ pieces: ChartPieces, _ look: ChartLook, _ sides: [ChartSides.Label]) -> some View {
        let plot = plot
        let options = options
        let hasNames = sides.contains(where: \.isInPlot)
        let content = GeometryReader { area in
            let _ = plot.frame = area.rect
            ChartPlot(pieces: pieces, look: look, size: area.size, hasNames: hasNames)
        }
        return ZStack {
            GeometryReader { area in
                ChartGrid(
                    lines: marks.contains { $0.kind == .sector }
                        ? [] : ChartSides(x: options.x, y: options.y, pieces: pieces).lines, size: area.size)
            }
            if let style = options.plot { style(AnyView(content)) } else { content }
            if options.x.select != nil || options.y.select != nil {
                GeometryReader { area in
                    Color.clear.contentShape(Rectangle())
                        .gesture(
                            LongPressGesture(minimumDuration: 0.1).sequenced(before: DragGesture(minimumDistance: 0))
                                .onChanged { state in
                                    guard case .second(_, let drag?) = state else { return }
                                    let x = Double(drag.location.x / max(1, area.size.width))
                                    let y = Double(drag.location.y / max(1, area.size.height))
                                    options.x.select?(pieces.x?.value(at: min(1, max(0, x))))
                                    let up = pieces.y?.names == nil ? 1 - y : y
                                    options.y.select?(pieces.y?.value(at: min(1, max(0, up))))
                                }
                                .onEnded { _ in
                                    options.x.select?(nil)
                                    options.y.select?(nil)
                                })
                }
            }
        }
    }
}

/// Which color and symbol each mark has, and the legend for them.
@MainActor struct ChartLook {
    struct Entry: Identifiable { let id: String, style: AnyShapeStyle, symbol: _ChartMark.Symbol }
    private var colors: [String: AnyShapeStyle] = [:], symbols: [String: BasicChartSymbolShape] = [:]
    private(set) var legend: [Entry] = []

    private static let palette: [Color] = [.blue, .green, .orange, .purple, .red, .teal, .yellow]
    private static let shapes: [BasicChartSymbolShape] = [
        .circle, .cross, .triangle, .plus, .square, .asterisk, .diamond,
    ]
    private static let lineShapes: [BasicChartSymbolShape] = [.circle, .square, .triangle, .diamond]

    init(pieces: ChartPieces, options: ChartOptions) {
        let own = options.colors ?? Self.palette.map { AnyShapeStyle($0) }
        for (i, style) in pieces.styles.enumerated() where !own.isEmpty {
            let place = options.colorNames?.firstIndex(of: style.name) ?? i
            colors[style.name] = options.colorOf?(style.value) ?? own[place % own.count]
        }
        let shapes = pieces.pieces.contains { $0.mark.kind == .line } ? Self.lineShapes : Self.shapes
        for (i, name) in pieces.symbols.enumerated() { symbols[name] = shapes[i % shapes.count] }
        let names = pieces.styles.map(\.name)
        for name in names + pieces.symbols.filter({ !names.contains($0) }) {
            legend.append(
                Entry(
                    id: name, style: colors[name] ?? AnyShapeStyle(.blue),
                    symbol: .shape(AnyShape(symbols[name] ?? .circle))))
        }
    }
    func style(_ mark: _ChartMark) -> AnyShapeStyle {
        mark.style ?? mark.styleKey.flatMap { colors[$0.value.name] } ?? AnyShapeStyle(.blue)
    }
    func symbol(_ mark: _ChartMark) -> _ChartMark.Symbol? {
        mark.symbol ?? mark.symbolKey.flatMap { symbols[$0.value.name] }.map { .shape(AnyShape($0)) }
    }
}

struct ChartLegend: View {
    let entries: [ChartLook.Entry], isColumn: Bool
    var body: some View {
        let entries = ForEach(entries) { entry in
            HStack(spacing: 5) {
                if case .shape(let shape) = entry.symbol { shape.fill(entry.style).frame(width: 8, height: 8) }
                Text(entry.id).font(.caption2).foregroundStyle(.secondary)
            }
        }
        if isColumn {
            VStack(alignment: .leading, spacing: 8) { entries }
        } else {
            ChartRows { entries }
        }
    }
}
/// Entries of a legend next to each other, on more rows where one is too short.
struct ChartRows: Layout {
    private func places(_ width: CGFloat, _ views: Subviews) -> (size: CGSize, all: [CGPoint]) {
        var (x, y, row, widest, all) = (CGFloat.zero, CGFloat.zero, CGFloat.zero, CGFloat.zero, [CGPoint]())
        for view in views {
            let size = view.sizeThatFits(.unspecified)
            if x > 0, x + size.width > width { (x, y, row) = (0, y + row + 4, 0) }
            all.append(CGPoint(x: x, y: y))
            (x, row, widest) = (x + size.width + 8, max(row, size.height), max(widest, x + size.width))
        }
        return (CGSize(width: widest, height: y + row), all)
    }
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Void) -> CGSize {
        places(proposal.width ?? .infinity, subviews).size
    }
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void) {
        for (view, place) in zip(subviews, places(bounds.width + 0.5, subviews).all) {
            view.place(at: CGPoint(x: bounds.minX + place.x, y: bounds.minY + place.y), proposal: .unspecified)
        }
    }
}
