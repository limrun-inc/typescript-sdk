/// What a chart shows.
@MainActor @preconcurrency public protocol ChartContent {
    associatedtype Body: ChartContent
    @ChartContentBuilder var body: Body { get }
    var _chartMarks: [_ChartMark] { get }
}
extension ChartContent {
    public var _chartMarks: [_ChartMark] { body._chartMarks }
}
extension Never: ChartContent { public var _chartMarks: [_ChartMark] { [] } }
extension ChartContent where Body == Never { public var body: Never { fatalError() } }

/// One bar, point or other shape. Points of the same line are one mark each.
public struct _ChartMark {
    enum Kind: Hashable { case bar, line, area, point, rule, rectangle, sector }
    /// Where a mark is on one axis: at a value, or from one to another.
    struct Span {
        var value: ChartValue?, start: ChartValue?, end: ChartValue?
        var all: [ChartValue] { [value, start, end].compactMap { $0 } }
    }
    enum Symbol { case shape(AnyShape), view(AnyView) }
    struct Note {
        let position: AnnotationPosition, alignment: Alignment, spacing: CGFloat?, content: AnyView
    }
    let kind: Kind
    var x = Span(), y = Span(), angle: ChartValue?
    var width = MarkDimension.automatic, height = MarkDimension.automatic
    var innerRadius = MarkDimension.automatic, outerRadius = MarkDimension.automatic, angularInset: CGFloat = 0
    var stacking: MarkStackingMethod?
    var style: AnyShapeStyle?, styleKey: ChartValue?
    var symbol: Symbol?, symbolKey: ChartValue?, symbolSize: CGSize?
    var series: ChartValue?, positionKey: ChartValue?
    var lineStyle: StrokeStyle?, interpolation: InterpolationMethod?
    var cornerRadius: CGFloat?, opacity = 1.0, offset = CGSize.zero, zIndex = 0.0
    var notes: [Note] = [], id: [AnyHashable] = [], name: String?
}

@resultBuilder @MainActor @preconcurrency public enum ChartContentBuilder {
    public static func buildExpression<C: ChartContent>(_ c: C) -> C { c }
    public static func buildBlock() -> _ChartMarks { _ChartMarks([]) }
    public static func buildBlock<C: ChartContent>(_ c: C) -> C { c }
    @_disfavoredOverload
    public static func buildBlock<each C: ChartContent>(_ c: repeat each C) -> _ChartMarks {
        var marks: [_ChartMark] = []
        repeat marks += (each c)._chartMarks
        return _ChartMarks(marks)
    }
    public static func buildIf<C: ChartContent>(_ c: C?) -> C? { c }
    public static func buildEither<A: ChartContent>(first: A) -> _ChartMarks { _ChartMarks(first._chartMarks) }
    public static func buildEither<B: ChartContent>(second: B) -> _ChartMarks { _ChartMarks(second._chartMarks) }
    public static func buildLimitedAvailability<C: ChartContent>(_ c: C) -> _ChartMarks {
        _ChartMarks(c._chartMarks)
    }
}
public struct _ChartMarks: ChartContent {
    public let _chartMarks: [_ChartMark]
    init(_ marks: [_ChartMark]) { _chartMarks = marks }
}
extension Optional: ChartContent where Wrapped: ChartContent {
    public var _chartMarks: [_ChartMark] { self?._chartMarks ?? [] }
}
extension Group: ChartContent where Content: ChartContent {
    public init(@ChartContentBuilder content: () -> Content) { self.init(content: content()) }
    public var _chartMarks: [_ChartMark] { content._chartMarks }
}
extension ForEach: ChartContent where Content: ChartContent {
    public init(
        _ data: Data, id: KeyPath<Data.Element, ID>, @ChartContentBuilder content: @escaping (Data.Element) -> Content
    ) {
        self.init(data: data, id: { $0[keyPath: id] }, content: content)
    }
    public init(_ data: Data, @ChartContentBuilder content: @escaping (Data.Element) -> Content)
    where Data.Element: Identifiable, ID == Data.Element.ID {
        self.init(data: data, id: { $0.id }, content: content)
    }
    public init(_ data: Range<Int>, @ChartContentBuilder content: @escaping (Int) -> Content)
    where Data == Range<Int>, ID == Int {
        self.init(data: data, id: { $0 }, content: content)
    }
    public var _chartMarks: [_ChartMark] {
        data.flatMap { element in
            let id = AnyHashable(id(element))
            return content(element)._chartMarks.map { mark in
                var mark = mark
                mark.id.append(id)
                return mark
            }
        }
    }
}

/// The size of a mark: points, a part of the room there is, or what is left after an inset.
public struct MarkDimension: ExpressibleByFloatLiteral, ExpressibleByIntegerLiteral {
    enum Kind { case automatic, fixed(CGFloat), inset(CGFloat), ratio(CGFloat) }
    let kind: Kind
    init(_ kind: Kind) { self.kind = kind }
    public init(floatLiteral value: Double) { kind = .fixed(CGFloat(value)) }
    public init(integerLiteral value: Int) { kind = .fixed(CGFloat(value)) }
    public static let automatic = Self(.automatic)
    public static func fixed(_ value: CGFloat) -> Self { Self(.fixed(value)) }
    public static func inset(_ value: CGFloat) -> Self { Self(.inset(value)) }
    public static func ratio(_ value: CGFloat) -> Self { Self(.ratio(value)) }

    func size(in room: CGFloat, automatic: CGFloat) -> CGFloat {
        switch kind {
        case .automatic: automatic
        case .fixed(let size): size
        case .inset(let inset): max(0, room - 2 * inset)
        case .ratio(let part): room * part
        }
    }
}

public struct MarkStackingMethod: Equatable, Sendable {
    enum Kind { case standard, normalized, center, unstacked }
    let kind: Kind
    public static let standard = Self(kind: .standard), normalized = Self(kind: .normalized)
    public static let center = Self(kind: .center), unstacked = Self(kind: .unstacked)
}

public struct InterpolationMethod: Sendable {
    enum Kind { case linear, monotone, catmullRom(CGFloat), cardinal(CGFloat), step(CGFloat) }
    let kind: Kind
    public static let linear = Self(kind: .linear), monotone = Self(kind: .monotone)
    public static let catmullRom = Self(kind: .catmullRom(0.5)), cardinal = Self(kind: .cardinal(0))
    public static let stepStart = Self(kind: .step(0)), stepCenter = Self(kind: .step(0.5))
    public static let stepEnd = Self(kind: .step(1))
    public static func catmullRom(alpha: CGFloat) -> Self { Self(kind: .catmullRom(alpha)) }
    public static func cardinal(tension: CGFloat) -> Self { Self(kind: .cardinal(tension)) }
}

public struct AnnotationPosition: Sendable {
    /// Which way from the mark: -1 is before or above it, 1 after or below it.
    let x: CGFloat, y: CGFloat
    var isAutomatic = false
    public static let automatic = Self(x: 0, y: -1, isAutomatic: true), overlay = Self(x: 0, y: 0)
    public static let top = Self(x: 0, y: -1), bottom = Self(x: 0, y: 1)
    public static let leading = Self(x: -1, y: 0), trailing = Self(x: 1, y: 0)
    public static let topLeading = Self(x: -1, y: -1), topTrailing = Self(x: 1, y: -1)
    public static let bottomLeading = Self(x: -1, y: 1), bottomTrailing = Self(x: 1, y: 1)
}

public struct AnnotationContext { public let targetSize: CGSize }

public struct AnnotationOverflowResolution: Sendable {
    public struct Strategy: Sendable {
        public static let automatic = Self(), disabled = Self(), fit = Self(), padScale = Self()
        public static func fit(to boundary: Boundary) -> Self { Self() }
    }
    public struct Boundary: Sendable { public static let automatic = Self(), plot = Self(), chart = Self() }
    public init(x: Strategy = .automatic, y: Strategy = .automatic) {}
    public static let automatic = Self()
}

public protocol ChartSymbolShape: Shape {}
public struct BasicChartSymbolShape: ChartSymbolShape {
    enum Kind { case circle, square, triangle, diamond, pentagon, plus, cross, asterisk }
    let kind: Kind
    public static let circle = Self(kind: .circle), square = Self(kind: .square), triangle = Self(kind: .triangle)
    public static let diamond = Self(kind: .diamond), pentagon = Self(kind: .pentagon), plus = Self(kind: .plus)
    public static let cross = Self(kind: .cross), asterisk = Self(kind: .asterisk)

    public func path(in rect: CGRect) -> Path {
        let center = CGPoint(x: rect.midX, y: rect.midY)
        let radius = min(rect.width, rect.height) / 2
        func corners(_ count: Int) -> Path {
            Path { path in
                for i in 0..<count {
                    let turn = CGFloat(i) / CGFloat(count) * 2 * .pi - .pi / 2
                    let point = CGPoint(x: center.x + cos(turn) * radius, y: center.y + sin(turn) * radius)
                    if i == 0 { path.move(to: point) } else { path.addLine(to: point) }
                }
                path.closeSubpath()
            }
        }
        func bars(_ count: Int, from start: CGFloat) -> Path {
            var all = Path()
            for i in 0..<count {
                let bar = Path(
                    roundedRect: CGRect(x: -radius, y: -radius / 3, width: 2 * radius, height: radius * 2 / 3),
                    cornerRadius: radius / 5)
                let turn = start + CGFloat(i) / CGFloat(count) * .pi
                all.addPath(
                    bar.applying(CGAffineTransform(translationX: center.x, y: center.y).rotated(by: turn)))
            }
            return all
        }
        switch kind {
        case .circle: return Circle().path(in: rect)
        case .square:
            let side = radius * 1.8
            return Path(
                roundedRect: CGRect(x: center.x - side / 2, y: center.y - side / 2, width: side, height: side),
                cornerRadius: side / 8)
        case .triangle: return corners(3)
        case .diamond: return corners(4)
        case .pentagon: return corners(5)
        case .plus: return bars(2, from: 0)
        case .cross: return bars(2, from: .pi / 4)
        case .asterisk: return bars(3, from: .pi / 6)
        }
    }
}
extension ChartSymbolShape where Self == BasicChartSymbolShape {
    public static var circle: BasicChartSymbolShape { BasicChartSymbolShape(kind: .circle) }
    public static var square: BasicChartSymbolShape { BasicChartSymbolShape(kind: .square) }
    public static var triangle: BasicChartSymbolShape { BasicChartSymbolShape(kind: .triangle) }
    public static var diamond: BasicChartSymbolShape { BasicChartSymbolShape(kind: .diamond) }
    public static var pentagon: BasicChartSymbolShape { BasicChartSymbolShape(kind: .pentagon) }
    public static var plus: BasicChartSymbolShape { BasicChartSymbolShape(kind: .plus) }
    public static var cross: BasicChartSymbolShape { BasicChartSymbolShape(kind: .cross) }
    public static var asterisk: BasicChartSymbolShape { BasicChartSymbolShape(kind: .asterisk) }
}

extension ChartContent {
    private func changed(_ change: (inout _ChartMark) -> Void) -> _ChartMarks {
        _ChartMarks(
            _chartMarks.map {
                var mark = $0
                change(&mark)
                return mark
            })
    }
    public func foregroundStyle<S: ShapeStyle>(_ style: S) -> some ChartContent {
        changed { if $0.styleKey == nil { $0.style = $0.style ?? AnyShapeStyle(style) } }
    }
    public func foregroundStyle<D: Plottable>(by value: PlottableValue<D>) -> some ChartContent {
        changed { if $0.style == nil { $0.styleKey = $0.styleKey ?? value.plotted } }
    }
    public func symbol<S: ChartSymbolShape>(_ symbol: S) -> some ChartContent {
        changed { $0.symbol = $0.symbol ?? .shape(AnyShape(symbol)) }
    }
    public func symbol<D: Plottable>(by value: PlottableValue<D>) -> some ChartContent {
        changed { $0.symbolKey = $0.symbolKey ?? value.plotted }
    }
    public func symbol<V: View>(@ViewBuilder symbol: () -> V) -> some ChartContent {
        let symbol = AnyView(symbol())
        return changed { $0.symbol = $0.symbol ?? .view(symbol) }
    }
    /// The area of the symbol, so four times as much is twice as wide.
    public func symbolSize(_ area: CGFloat) -> some ChartContent {
        let side = 2 * (area / .pi).squareRoot()
        return symbolSize(CGSize(width: side, height: side))
    }
    public func symbolSize(_ size: CGSize) -> some ChartContent { changed { $0.symbolSize = $0.symbolSize ?? size } }
    public func position<D: Plottable>(
        by value: PlottableValue<D>, axis: Axis? = nil, span: MarkDimension = .automatic
    ) -> some ChartContent { changed { $0.positionKey = $0.positionKey ?? value.plotted } }
    public func lineStyle(_ style: StrokeStyle) -> some ChartContent {
        changed { $0.lineStyle = $0.lineStyle ?? style }
    }
    public func interpolationMethod(_ method: InterpolationMethod) -> some ChartContent {
        changed { $0.interpolation = $0.interpolation ?? method }
    }
    public func opacity(_ opacity: Double) -> some ChartContent { changed { $0.opacity *= opacity } }
    public func cornerRadius(_ radius: CGFloat, style: RoundedCornerStyle = .continuous) -> some ChartContent {
        changed { $0.cornerRadius = $0.cornerRadius ?? radius }
    }
    public func offset(_ offset: CGSize) -> some ChartContent { self.offset(x: offset.width, y: offset.height) }
    public func offset(x: CGFloat = 0, y: CGFloat = 0) -> some ChartContent {
        changed {
            $0.offset.width += x
            $0.offset.height += y
        }
    }
    public func zIndex(_ value: Double) -> some ChartContent { changed { $0.zIndex = value } }
    public func annotation<C: View>(
        position: AnnotationPosition = .automatic, alignment: Alignment = .center, spacing: CGFloat? = nil,
        @ViewBuilder content: () -> C
    ) -> some ChartContent {
        let note = _ChartMark.Note(
            position: position, alignment: alignment, spacing: spacing, content: AnyView(content()))
        return changed { $0.notes.append(note) }
    }
    public func annotation<C: View>(
        position: AnnotationPosition = .automatic, alignment: Alignment = .center, spacing: CGFloat? = nil,
        overflowResolution: AnnotationOverflowResolution, @ViewBuilder content: () -> C
    ) -> some ChartContent {
        annotation(position: position, alignment: alignment, spacing: spacing, content: content)
    }
    public func alignsMarkStylesWithPlotArea(_ aligns: Bool = true) -> some ChartContent { self }
    public func accessibilityLabel(_ label: some StringProtocol) -> some ChartContent {
        changed { $0.name = String(label) }
    }
    public func accessibilityLabel(_ label: LocalizedStringKey) -> some ChartContent {
        changed { $0.name = label.plain }
    }
    public func accessibilityValue(_ value: some StringProtocol) -> some ChartContent { self }
    public func accessibilityHidden(_ hidden: Bool) -> some ChartContent { self }
}
