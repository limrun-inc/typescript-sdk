/// What the modifiers of a chart say about it.
struct ChartOptions {
    struct Side {
        var axes: [_Axis]?, isHidden = false, domain: ChartDomain?
        var title: AnyView?, titleAlignment = Alignment.center, titlePosition = AnnotationPosition.automatic
        var select: ((_Plotted?) -> Void)?
        /// How many values the axis shows at most, which also decides where it ends.
        var count: Int { if case .automatic(let count)? = axes?.first?.values.kind { count } else { 5 } }
    }
    var x = Side(), y = Side()
    var colors: [AnyShapeStyle]?, colorNames: [String]?, colorOf: ((_Plotted) -> AnyShapeStyle)?
    var legendIsHidden = false, legendPosition = AnnotationPosition.automatic, legendAlignment: Alignment?
    var legendSpacing: CGFloat?, legend: AnyView?
    var plot: ((AnyView) -> AnyView)?
    var overlay: ((ChartProxy) -> AnyView)?, background: ((ChartProxy) -> AnyView)?
}
private struct ChartOptionsKey: EnvironmentKey { static let defaultValue = ChartOptions() }
extension EnvironmentValues {
    var chart: ChartOptions {
        get { self[ChartOptionsKey.self] }
        set { self[ChartOptionsKey.self] = newValue }
    }
}

public struct ChartPlotContent: View {
    let content: AnyView
    public var body: some View { content }
}

extension View {
    private func chart(_ change: @escaping (inout ChartOptions) -> Void) -> some View {
        transformEnvironment(\.chart, transform: change)
    }

    public func chartXAxis(_ visibility: Visibility) -> some View { chart { $0.x.isHidden = visibility == .hidden } }
    public func chartYAxis(_ visibility: Visibility) -> some View { chart { $0.y.isHidden = visibility == .hidden } }
    public func chartXAxis<A: AxisContent>(@AxisContentBuilder content: () -> A) -> some View {
        let axes = content()._axes
        return chart { $0.x.axes = axes }
    }
    public func chartYAxis<A: AxisContent>(@AxisContentBuilder content: () -> A) -> some View {
        let axes = content()._axes
        return chart { $0.y.axes = axes }
    }

    public func chartXAxisLabel(
        _ label: LocalizedStringKey, position: AnnotationPosition = .automatic, alignment: Alignment? = nil,
        spacing: CGFloat? = nil
    ) -> some View { chartXAxisLabel(position: position, alignment: alignment) { Text(label) } }
    @_disfavoredOverload public func chartXAxisLabel(
        _ label: some StringProtocol, position: AnnotationPosition = .automatic, alignment: Alignment? = nil,
        spacing: CGFloat? = nil
    ) -> some View { chartXAxisLabel(position: position, alignment: alignment) { Text(label) } }
    public func chartXAxisLabel<C: View>(
        position: AnnotationPosition = .automatic, alignment: Alignment? = nil, spacing: CGFloat? = nil,
        @ViewBuilder content: () -> C
    ) -> some View {
        let title = AnyView(content())
        return chart {
            ($0.x.title, $0.x.titlePosition) = (title, position)
            $0.x.titleAlignment = alignment ?? .leading
        }
    }
    public func chartYAxisLabel(
        _ label: LocalizedStringKey, position: AnnotationPosition = .automatic, alignment: Alignment? = nil,
        spacing: CGFloat? = nil
    ) -> some View { chartYAxisLabel(position: position, alignment: alignment) { Text(label) } }
    @_disfavoredOverload public func chartYAxisLabel(
        _ label: some StringProtocol, position: AnnotationPosition = .automatic, alignment: Alignment? = nil,
        spacing: CGFloat? = nil
    ) -> some View { chartYAxisLabel(position: position, alignment: alignment) { Text(label) } }
    public func chartYAxisLabel<C: View>(
        position: AnnotationPosition = .automatic, alignment: Alignment? = nil, spacing: CGFloat? = nil,
        @ViewBuilder content: () -> C
    ) -> some View {
        let title = AnyView(content())
        return chart {
            ($0.y.title, $0.y.titlePosition) = (title, position)
            $0.y.titleAlignment = alignment ?? .trailing
        }
    }

    public func chartXScale<D: ScaleDomain>(domain: D, type: ScaleType? = nil) -> some View {
        let domain = ChartDomain(domain)
        return chart { $0.x.domain = domain }
    }
    public func chartYScale<D: ScaleDomain>(domain: D, type: ScaleType? = nil) -> some View {
        let domain = ChartDomain(domain)
        return chart { $0.y.domain = domain }
    }

    public func chartForegroundStyleScale<D: Plottable, S: ShapeStyle>(
        _ mapping: KeyValuePairs<D, S>
    ) -> some View { chartForegroundStyleScale(domain: mapping.map(\.key), range: mapping.map(\.value)) }
    public func chartForegroundStyleScale<D: Plottable, S: ShapeStyle>(domain: [D], range: [S]) -> some View {
        let names = domain.map(\.plotted.name)
        let colors = range.map { AnyShapeStyle($0) }
        return chart { ($0.colorNames, $0.colors) = (names, colors) }
    }
    public func chartForegroundStyleScale<D: Plottable>(domain: [D]) -> some View {
        let names = domain.map(\.plotted.name)
        return chart { $0.colorNames = names }
    }
    public func chartForegroundStyleScale<S: ShapeStyle>(range: [S]) -> some View {
        let colors = range.map { AnyShapeStyle($0) }
        return chart { $0.colors = colors }
    }
    public func chartForegroundStyleScale<D: Plottable, S: ShapeStyle>(
        domain: [D], mapping: @escaping (D) -> S
    ) -> some View { chartForegroundStyleScale(domain: domain, range: domain.map(mapping)) }
    public func chartForegroundStyleScale<D: Plottable, S: ShapeStyle>(
        mapping: @escaping (D) -> S
    ) -> some View {
        chart { $0.colorOf = { value in D.from(value).map { AnyShapeStyle(mapping($0)) } ?? AnyShapeStyle(.blue) } }
    }

    public func chartLegend(_ visibility: Visibility) -> some View {
        chart { $0.legendIsHidden = visibility == .hidden }
    }
    public func chartLegend(
        position: AnnotationPosition = .automatic, alignment: Alignment? = nil, spacing: CGFloat? = nil
    ) -> some View {
        chart { ($0.legendPosition, $0.legendAlignment, $0.legendSpacing) = (position, alignment, spacing) }
    }
    public func chartLegend<C: View>(
        position: AnnotationPosition = .automatic, alignment: Alignment? = nil, spacing: CGFloat? = nil,
        @ViewBuilder content: () -> C
    ) -> some View {
        let legend = AnyView(content())
        return chart {
            $0.legend = legend
            ($0.legendPosition, $0.legendAlignment, $0.legendSpacing) = (position, alignment, spacing)
        }
    }

    public func chartPlotStyle<C: View>(@ViewBuilder content: @escaping (ChartPlotContent) -> C) -> some View {
        chart { $0.plot = { AnyView(content(ChartPlotContent(content: $0))) } }
    }
    public func chartOverlay<V: View>(
        alignment: Alignment = .center, @ViewBuilder content: @escaping (ChartProxy) -> V
    ) -> some View { chart { $0.overlay = { AnyView(content($0)) } } }
    public func chartBackground<V: View>(
        alignment: Alignment = .center, @ViewBuilder content: @escaping (ChartProxy) -> V
    ) -> some View { chart { $0.background = { AnyView(content($0)) } } }

    /// Sets the value under a finger that rests on the chart.
    public func chartXSelection<P: Plottable>(value: Binding<P?>) -> some View {
        chart { $0.x.select = { value.wrappedValue = $0.flatMap { P.from($0) } } }
    }
    public func chartYSelection<P: Plottable>(value: Binding<P?>) -> some View {
        chart { $0.y.select = { value.wrappedValue = $0.flatMap { P.from($0) } } }
    }
}
extension ChartDomain {
    fileprivate init(_ domain: some ScaleDomain) {
        self.init(values: domain._values, hasZero: (domain as? AutomaticScaleDomain)?.hasZero ?? true)
    }
}
public struct ScaleType: Sendable { public static let linear = Self(), date = Self(), category = Self() }

/// Where a chart shows its marks, for what an app draws over it.
@MainActor @preconcurrency public struct ChartProxy {
    final class Plot {
        var frame = CGRect.zero, x: ChartScale?, y: ChartScale?
    }
    let plot: Plot

    public var plotSize: CGSize { plot.frame.size }
    public var plotAreaSize: CGSize { plot.frame.size }
    public var plotFrame: Anchor<CGRect>? {
        let plot = plot
        return Anchor { plot.frame }
    }
    public var plotAreaFrame: Anchor<CGRect> {
        let plot = plot
        return Anchor { plot.frame }
    }
    public func position<P: Plottable>(forX value: P) -> CGFloat? {
        plot.x?.part(of: value.plotted).map { CGFloat($0) * plot.frame.width }
    }
    public func position<P: Plottable>(forY value: P) -> CGFloat? {
        guard let y = plot.y, let part = y.part(of: value.plotted) else { return nil }
        return CGFloat(y.names == nil ? 1 - part : part) * plot.frame.height
    }
    public func position<X: Plottable, Y: Plottable>(for value: (x: X, y: Y)) -> CGPoint? {
        guard let x = position(forX: value.x), let y = position(forY: value.y) else { return nil }
        return CGPoint(x: x, y: y)
    }
    public func value<P: Plottable>(atX x: CGFloat, as type: P.Type = P.self) -> P? {
        plot.x?.value(at: Double(x / max(1, plot.frame.width))).flatMap { P.from($0) }
    }
    public func value<P: Plottable>(atY y: CGFloat, as type: P.Type = P.self) -> P? {
        guard let scale = plot.y else { return nil }
        let part = Double(y / max(1, plot.frame.height))
        return scale.value(at: scale.names == nil ? 1 - part : part).flatMap { P.from($0) }
    }
    public func value<X: Plottable, Y: Plottable>(at point: CGPoint, as type: (X, Y).Type = (X, Y).self) -> (X, Y)? {
        guard let x = value(atX: point.x, as: X.self), let y = value(atY: point.y, as: Y.self) else { return nil }
        return (x, y)
    }
}
