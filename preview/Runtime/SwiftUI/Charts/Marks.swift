public struct BarMark: ChartContent {
    public let _chartMarks: [_ChartMark]
    private init(
        x: _ChartMark.Span = .init(), y: _ChartMark.Span = .init(), width: MarkDimension = .automatic,
        height: MarkDimension = .automatic, stacking: MarkStackingMethod? = nil
    ) {
        _chartMarks = [_ChartMark(kind: .bar, x: x, y: y, width: width, height: height, stacking: stacking)]
    }
    public init<X: Plottable, Y: Plottable>(
        x: PlottableValue<X>, y: PlottableValue<Y>, width: MarkDimension = .automatic,
        height: MarkDimension = .automatic, stacking: MarkStackingMethod = .standard
    ) {
        self.init(
            x: .init(value: x.plotted), y: .init(value: y.plotted), width: width, height: height, stacking: stacking)
    }
    public init<X: Plottable, Y: Plottable>(
        x: PlottableValue<X>, yStart: PlottableValue<Y>, yEnd: PlottableValue<Y>, width: MarkDimension = .automatic
    ) {
        self.init(x: .init(value: x.plotted), y: .init(start: yStart.plotted, end: yEnd.plotted), width: width)
    }
    public init<X: Plottable, Y: Plottable>(
        xStart: PlottableValue<X>, xEnd: PlottableValue<X>, y: PlottableValue<Y>, height: MarkDimension = .automatic
    ) {
        self.init(x: .init(start: xStart.plotted, end: xEnd.plotted), y: .init(value: y.plotted), height: height)
    }
    public init<X: Plottable>(
        x: PlottableValue<X>, yStart: CGFloat? = nil, yEnd: CGFloat? = nil, width: MarkDimension = .automatic,
        stacking: MarkStackingMethod = .standard
    ) { self.init(x: .init(value: x.plotted), width: width, stacking: stacking) }
    public init<Y: Plottable>(
        xStart: CGFloat? = nil, xEnd: CGFloat? = nil, y: PlottableValue<Y>, height: MarkDimension = .automatic,
        stacking: MarkStackingMethod = .standard
    ) { self.init(y: .init(value: y.plotted), height: height, stacking: stacking) }
    public init<X: Plottable>(
        xStart: PlottableValue<X>, xEnd: PlottableValue<X>, yStart: CGFloat? = nil, yEnd: CGFloat? = nil
    ) { self.init(x: .init(start: xStart.plotted, end: xEnd.plotted)) }
}

public struct LineMark: ChartContent {
    public let _chartMarks: [_ChartMark]
    public init<X: Plottable, Y: Plottable>(x: PlottableValue<X>, y: PlottableValue<Y>) {
        _chartMarks = [_ChartMark(kind: .line, x: .init(value: x.plotted), y: .init(value: y.plotted))]
    }
    public init<X: Plottable, Y: Plottable, S: Plottable>(
        x: PlottableValue<X>, y: PlottableValue<Y>, series: PlottableValue<S>
    ) {
        _chartMarks = [
            _ChartMark(
                kind: .line, x: .init(value: x.plotted), y: .init(value: y.plotted), series: series.plotted)
        ]
    }
}

public struct AreaMark: ChartContent {
    public let _chartMarks: [_ChartMark]
    public init<X: Plottable, Y: Plottable>(
        x: PlottableValue<X>, y: PlottableValue<Y>, stacking: MarkStackingMethod = .standard
    ) {
        _chartMarks = [
            _ChartMark(kind: .area, x: .init(value: x.plotted), y: .init(value: y.plotted), stacking: stacking)
        ]
    }
    public init<X: Plottable, Y: Plottable, S: Plottable>(
        x: PlottableValue<X>, y: PlottableValue<Y>, series: PlottableValue<S>, stacking: MarkStackingMethod = .standard
    ) {
        _chartMarks = [
            _ChartMark(
                kind: .area, x: .init(value: x.plotted), y: .init(value: y.plotted), stacking: stacking,
                series: series.plotted)
        ]
    }
    public init<X: Plottable, Y: Plottable>(
        x: PlottableValue<X>, yStart: PlottableValue<Y>, yEnd: PlottableValue<Y>
    ) {
        _chartMarks = [
            _ChartMark(kind: .area, x: .init(value: x.plotted), y: .init(start: yStart.plotted, end: yEnd.plotted))
        ]
    }
}

public struct PointMark: ChartContent {
    public let _chartMarks: [_ChartMark]
    public init<X: Plottable, Y: Plottable>(x: PlottableValue<X>, y: PlottableValue<Y>) {
        _chartMarks = [_ChartMark(kind: .point, x: .init(value: x.plotted), y: .init(value: y.plotted))]
    }
    public init<X: Plottable>(x: PlottableValue<X>, y: CGFloat? = nil) {
        _chartMarks = [_ChartMark(kind: .point, x: .init(value: x.plotted))]
    }
    public init<Y: Plottable>(x: CGFloat? = nil, y: PlottableValue<Y>) {
        _chartMarks = [_ChartMark(kind: .point, y: .init(value: y.plotted))]
    }
}

public struct RuleMark: ChartContent {
    public let _chartMarks: [_ChartMark]
    public init<X: Plottable>(x: PlottableValue<X>, yStart: CGFloat? = nil, yEnd: CGFloat? = nil) {
        _chartMarks = [_ChartMark(kind: .rule, x: .init(value: x.plotted))]
    }
    public init<Y: Plottable>(xStart: CGFloat? = nil, xEnd: CGFloat? = nil, y: PlottableValue<Y>) {
        _chartMarks = [_ChartMark(kind: .rule, y: .init(value: y.plotted))]
    }
    public init<X: Plottable, Y: Plottable>(
        x: PlottableValue<X>, yStart: PlottableValue<Y>, yEnd: PlottableValue<Y>
    ) {
        _chartMarks = [
            _ChartMark(kind: .rule, x: .init(value: x.plotted), y: .init(start: yStart.plotted, end: yEnd.plotted))
        ]
    }
    public init<X: Plottable, Y: Plottable>(
        xStart: PlottableValue<X>, xEnd: PlottableValue<X>, y: PlottableValue<Y>
    ) {
        _chartMarks = [
            _ChartMark(kind: .rule, x: .init(start: xStart.plotted, end: xEnd.plotted), y: .init(value: y.plotted))
        ]
    }
}

public struct RectangleMark: ChartContent {
    public let _chartMarks: [_ChartMark]
    public init<X: Plottable, Y: Plottable>(
        x: PlottableValue<X>, y: PlottableValue<Y>, width: MarkDimension = .automatic,
        height: MarkDimension = .automatic
    ) {
        _chartMarks = [
            _ChartMark(
                kind: .rectangle, x: .init(value: x.plotted), y: .init(value: y.plotted), width: width, height: height)
        ]
    }
    public init<X: Plottable, Y: Plottable>(
        xStart: PlottableValue<X>, xEnd: PlottableValue<X>, yStart: PlottableValue<Y>, yEnd: PlottableValue<Y>
    ) {
        _chartMarks = [
            _ChartMark(
                kind: .rectangle, x: .init(start: xStart.plotted, end: xEnd.plotted),
                y: .init(start: yStart.plotted, end: yEnd.plotted))
        ]
    }
    public init<X: Plottable>(
        xStart: PlottableValue<X>, xEnd: PlottableValue<X>, yStart: CGFloat? = nil, yEnd: CGFloat? = nil
    ) { _chartMarks = [_ChartMark(kind: .rectangle, x: .init(start: xStart.plotted, end: xEnd.plotted))] }
    public init<Y: Plottable>(
        xStart: CGFloat? = nil, xEnd: CGFloat? = nil, yStart: PlottableValue<Y>, yEnd: PlottableValue<Y>
    ) { _chartMarks = [_ChartMark(kind: .rectangle, y: .init(start: yStart.plotted, end: yEnd.plotted))] }
}

public struct SectorMark: ChartContent {
    public let _chartMarks: [_ChartMark]
    public init<V: Plottable>(
        angle: PlottableValue<V>, innerRadius: MarkDimension = .automatic, outerRadius: MarkDimension = .automatic,
        angularInset: CGFloat? = nil
    ) {
        _chartMarks = [
            _ChartMark(
                kind: .sector, angle: angle.plotted, innerRadius: innerRadius, outerRadius: outerRadius,
                angularInset: angularInset ?? 0)
        ]
    }
}
