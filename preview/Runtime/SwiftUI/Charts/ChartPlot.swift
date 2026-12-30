/// The marks of a chart in the room between its axes.
struct ChartPlot: View {
    let pieces: ChartPieces, look: ChartLook, size: CGSize, hasNames: Bool

    var body: some View {
        let total = pieces.pieces.reduce(0.0) { $0 + ($1.mark.angle?.value.number ?? 0) }
        var turn = 0.0
        let sectors = pieces.pieces.map { piece -> (Double, Double) in
            guard let amount = piece.mark.angle?.value.number, total > 0 else { return (0, 0) }
            defer { turn += amount / total }
            return (turn, turn + amount / total)
        }
        ZStack(alignment: .topLeading) {
            ForEach(Array(pieces.pieces.enumerated()), id: \.element.id) { i, piece in
                mark(piece, sectors[i])
                    .opacity(piece.mark.opacity)
                    .offset(piece.mark.offset)
            }
            ForEach(notes(sectors), id: \.id) { note in
                note.content.fixedSize()
                    .frame(width: 0, height: 0, alignment: note.alignment)
                    .offset(x: note.point.x, y: note.point.y)
            }
        }
        .frame(width: size.width, height: size.height, alignment: .topLeading)
    }

    // MARK: Places

    /// Turns parts of the plot into points; y counts up unless the axis has names.
    private func down(_ part: Double) -> CGFloat { CGFloat(pieces.y?.names == nil ? 1 - part : part) * size.height }

    /// Where a mark is on one axis if it is as wide as its room allows. A bar takes 70% of it.
    private func room(
        _ ends: ChartPieces.Ends?, _ length: CGFloat, _ dimension: MarkDimension, _ piece: ChartPieces.Piece,
        reserved: CGFloat = 0
    ) -> (start: CGFloat, length: CGFloat) {
        guard let ends else { return (0, length) }
        let from = CGFloat(min(ends.from, ends.to)) * length + reserved
        let all = max(0, CGFloat(abs(ends.to - ends.from)) * length - reserved)
        guard all > 0 else {
            let wide = dimension.size(in: 8, automatic: 8)
            return (from - wide / 2, wide)
        }
        guard piece.mark.kind == .bar else {
            let wide = dimension.size(in: all, automatic: all)
            return (from + (all - wide) / 2, wide)
        }
        guard piece.places > 1 else {
            let wide = dimension.size(in: all, automatic: all * 0.7)
            return (from + (all - wide) / 2, wide)
        }
        let each = all * 0.7 / CGFloat(piece.places)
        let wide = dimension.size(in: each, automatic: each * 0.7)
        return (from + all * 0.15 + each * (CGFloat(piece.place) + 0.5) - wide / 2, wide)
    }

    private func frame(_ piece: ChartPieces.Piece) -> CGRect {
        let mark = piece.mark
        func along(_ ends: ChartPieces.Ends?, _ length: CGFloat, isUp: Bool) -> (start: CGFloat, length: CGFloat) {
            guard let ends else { return (0, length) }
            let from = isUp ? 1 - max(ends.from, ends.to) : min(ends.from, ends.to)
            return (CGFloat(from) * length, CGFloat(abs(ends.to - ends.from)) * length)
        }
        let isUp = pieces.y?.names == nil
        let hasXEnds = mark.x.start != nil
        let hasYEnds = mark.y.start != nil
        let isSideways = mark.kind == .bar && pieces.isSideways
        let x =
            isSideways || hasXEnds
            ? along(piece.x, size.width, isUp: false) : room(piece.x, size.width, mark.width, piece)
        let y: (start: CGFloat, length: CGFloat)
        if (mark.kind == .bar && !isSideways) || hasYEnds {
            y = along(piece.y, size.height, isUp: isUp)
        } else {
            let ends = isUp ? piece.y.map { ChartPieces.Ends(from: 1 - $0.to, to: 1 - $0.from) } : piece.y
            y = room(ends, size.height, mark.height, piece, reserved: hasNames ? 52.0 / 3 : 0)
        }
        return CGRect(x: x.start, y: y.start, width: x.length, height: y.length)
    }

    private func center(_ piece: ChartPieces.Piece) -> CGPoint {
        CGPoint(
            x: piece.x.map { CGFloat(($0.from + $0.to) / 2) * size.width } ?? size.width / 2,
            y: piece.y.map { down(($0.from + $0.to) / 2) } ?? size.height / 2)
    }

    // MARK: Marks

    @ViewBuilder private func mark(_ piece: ChartPieces.Piece, _ turn: (Double, Double)) -> some View {
        let mark = piece.mark
        let style = look.style(mark)
        switch mark.kind {
        case .bar, .rectangle:
            let frame = frame(piece)
            shape(piece).fill(style).frame(width: frame.width, height: frame.height).offset(
                x: frame.minX, y: frame.minY)
        case .rule:
            let line = mark.lineStyle ?? StrokeStyle(lineWidth: 2, lineCap: .round)
            let (from, to) = rule(piece)
            ChartLine(points: ChartPoints(numbers: [0, 0, 0, 1, 1, 1]), isArea: false, method: .linear)
                .stroke(style, style: line)
                .frame(width: to.x - from.x, height: to.y - from.y)
                .offset(x: from.x, y: from.y)
        case .point:
            let point = center(piece)
            symbol(
                mark, look.symbol(mark) ?? .shape(AnyShape(BasicChartSymbolShape.circle)), style, isHollow: false, point
            )
        case .line, .area:
            let (bounds, numbers) = line(piece)
            let shape = ChartLine(
                points: ChartPoints(numbers: numbers), isArea: mark.kind == .area,
                method: mark.interpolation ?? .linear)
            Group {
                if mark.kind == .area {
                    shape.fill(style)
                } else {
                    shape.stroke(
                        style, style: mark.lineStyle ?? StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                }
            }
            .frame(width: bounds.width, height: bounds.height)
            .offset(x: bounds.minX, y: bounds.minY)
            if mark.kind == .line, let symbol = look.symbol(mark) {
                ForEach(piece.points.indices, id: \.self) { i in
                    self.symbol(
                        mark, symbol, style, isHollow: mark.symbolKey != nil,
                        CGPoint(x: CGFloat(piece.points[i].x) * size.width, y: down(piece.points[i].y.to)))
                }
            }
        case .sector:
            ChartSector(
                from: turn.0, to: turn.1, inner: mark.innerRadius, outer: mark.outerRadius, inset: mark.angularInset,
                corner: mark.cornerRadius ?? 0
            )
            .fill(style)
            .frame(width: size.width, height: size.height)
        }
    }

    private func shape(_ piece: ChartPieces.Piece) -> UnevenRoundedRectangle {
        let mark = piece.mark
        guard mark.kind == .bar else { return UnevenRoundedRectangle(corners: mark.cornerRadius ?? 0) }
        if let radius = mark.cornerRadius { return UnevenRoundedRectangle(corners: radius) }
        let ends = pieces.isSideways ? piece.x : piece.y
        // Bars from one value to another are round on both sides, others where they end.
        if (pieces.isSideways ? mark.x : mark.y).start != nil { return UnevenRoundedRectangle(corners: 2) }
        guard let ends, ends.isOuter else { return UnevenRoundedRectangle(corners: 0) }
        let isPositive = ends.to >= ends.from
        if pieces.isSideways {
            let (left, right): (CGFloat, CGFloat) = isPositive ? (0, 2) : (2, 0)
            return UnevenRoundedRectangle(
                topLeadingRadius: left, bottomLeadingRadius: left, bottomTrailingRadius: right, topTrailingRadius: right
            )
        }
        let (top, bottom): (CGFloat, CGFloat) = isPositive ? (2, 0) : (0, 2)
        return UnevenRoundedRectangle(
            topLeadingRadius: top, bottomLeadingRadius: bottom, bottomTrailingRadius: bottom, topTrailingRadius: top)
    }

    private func rule(_ piece: ChartPieces.Piece) -> (from: CGPoint, to: CGPoint) {
        let mark = piece.mark
        let center = center(piece)
        let x: (CGFloat, CGFloat) =
            if mark.x.value != nil { (center.x, center.x) } else if let ends = piece.x {
                (CGFloat(min(ends.from, ends.to)) * size.width, CGFloat(max(ends.from, ends.to)) * size.width)
            } else { (0, size.width) }
        let y: (CGFloat, CGFloat) =
            if mark.y.value != nil { (center.y, center.y) } else if let ends = piece.y {
                (min(down(ends.from), down(ends.to)), max(down(ends.from), down(ends.to)))
            } else { (0, size.height) }
        return (CGPoint(x: x.0, y: y.0), CGPoint(x: x.1, y: y.1))
    }

    /// The points as parts of the room they take, so that a gradient goes from one end of the line to the other.
    private func line(_ piece: ChartPieces.Piece) -> (CGRect, [Double]) {
        let points = piece.points.map {
            (x: CGFloat($0.x) * size.width, from: down($0.y.from), to: down($0.y.to))
        }
        let left = points.map(\.x).min() ?? 0
        let right = points.map(\.x).max() ?? 0
        let isArea = piece.mark.kind == .area
        let ys = points.map(\.to) + (isArea ? points.map(\.from) : [])
        let top = ys.min() ?? 0
        let bottom = ys.max() ?? 0
        let bounds = CGRect(x: left, y: top, width: max(right - left, 0.01), height: max(bottom - top, 0.01))
        return (
            bounds,
            points.flatMap {
                [
                    Double(($0.x - left) / bounds.width), Double(($0.from - top) / bounds.height),
                    Double(($0.to - top) / bounds.height),
                ]
            }
        )
    }

    @ViewBuilder private func symbol(
        _ mark: _ChartMark, _ symbol: _ChartMark.Symbol, _ style: AnyShapeStyle, isHollow: Bool, _ point: CGPoint
    ) -> some View {
        let size = mark.symbolSize ?? CGSize(width: 8, height: 8)
        Group {
            switch symbol {
            case .shape(let shape):
                if isHollow {
                    ZStack {
                        shape.fill(style)
                        shape.fill(.background).padding(2)
                    }
                } else {
                    shape.fill(style)
                }
            case .view(let view): view.fixedSize()
            }
        }
        .frame(width: size.width, height: size.height)
        .offset(x: point.x - size.width / 2, y: point.y - size.height / 2)
    }

    // MARK: Annotations

    private struct Note { let id: String, content: AnyView, point: CGPoint, alignment: Alignment }
    private func notes(_ sectors: [(Double, Double)]) -> [Note] {
        pieces.pieces.enumerated().flatMap { i, piece in
            piece.mark.notes.enumerated().map { j, note in
                let frame: CGRect
                switch piece.mark.kind {
                case .bar, .rectangle: frame = self.frame(piece)
                case .rule:
                    let (from, to) = rule(piece)
                    frame = CGRect(x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y)
                case .sector:
                    let room = min(size.width, size.height) / 2
                    let outer = piece.mark.outerRadius.size(in: room, automatic: room)
                    let radius = (outer + piece.mark.innerRadius.size(in: room, automatic: 0)) / 2
                    let turn = CGFloat(sectors[i].0 + sectors[i].1) * .pi - .pi / 2
                    frame = CGRect(
                        x: size.width / 2 + cos(turn) * radius, y: size.height / 2 + sin(turn) * radius, width: 0,
                        height: 0)
                default:
                    let side = piece.mark.symbolSize ?? CGSize(width: 8, height: 8)
                    let middle = center(piece)
                    frame = CGRect(
                        x: middle.x - side.width / 2, y: middle.y - side.height / 2, width: side.width,
                        height: side.height)
                }
                let (x, y) = (note.position.x, note.position.y)
                let gap = note.spacing ?? 4
                // Beside a mark the alignment says where along that side; over it, where in it.
                let across = x == 0 ? note.alignment.horizontal : x < 0 ? .trailing : .leading
                let up = y == 0 ? note.alignment.vertical : y < 0 ? .bottom : .top
                let pointX =
                    x < 0
                    ? frame.minX - gap
                    : x > 0
                        ? frame.maxX + gap
                        : across == .leading ? frame.minX : across == .trailing ? frame.maxX : frame.midX
                let pointY =
                    y < 0
                    ? frame.minY - gap
                    : y > 0
                        ? frame.maxY + gap
                        : up == .top ? frame.minY : up == .bottom ? frame.maxY : frame.midY
                return Note(
                    id: "\(i) \(j)", content: note.content, point: CGPoint(x: pointX, y: pointY),
                    alignment: Alignment(horizontal: across, vertical: up))
            }
        }
    }
}
extension UnevenRoundedRectangle {
    fileprivate init(corners radius: CGFloat) {
        self.init(
            topLeadingRadius: radius, bottomLeadingRadius: radius, bottomTrailingRadius: radius,
            topTrailingRadius: radius)
    }
}
