/// One value that an axis marks.
public struct AxisValue {
    public let index: Int, count: Int
    let value: _Plotted
    public func `as`<P: Plottable>(_ type: P.Type) -> P? { P.from(value) }
}

/// A line, tick or label at each marked value.
@MainActor @preconcurrency public protocol AxisMark { var _parts: [_AxisPart] { get } }
public struct _AxisPart {
    enum Kind { case line, tick(CGFloat?), label(AnyView?, (_Plotted) -> String?) }
    let kind: Kind
    var isCentered: Bool?, stroke: StrokeStyle?, style: AnyShapeStyle?, font: Font?, offset = CGSize.zero
}
public struct _AxisParts: AxisMark {
    public let _parts: [_AxisPart]
    init(_ parts: [_AxisPart]) { _parts = parts }
}
extension Optional: AxisMark where Wrapped: AxisMark {
    public var _parts: [_AxisPart] { self?._parts ?? [] }
}
extension AxisMark {
    private func changed(_ change: (inout _AxisPart) -> Void) -> _AxisParts {
        _AxisParts(
            _parts.map {
                var part = $0
                change(&part)
                return part
            })
    }
    public func foregroundStyle<S: ShapeStyle>(_ style: S) -> some AxisMark {
        changed { $0.style = $0.style ?? AnyShapeStyle(style) }
    }
    public func font(_ font: Font?) -> some AxisMark { changed { $0.font = $0.font ?? font } }
    public func offset(x: CGFloat = 0, y: CGFloat = 0) -> some AxisMark {
        changed { $0.offset = CGSize(width: $0.offset.width + x, height: $0.offset.height + y) }
    }
}
@resultBuilder @MainActor @preconcurrency public enum AxisMarkBuilder {
    public static func buildExpression<M: AxisMark>(_ mark: M) -> M { mark }
    public static func buildBlock(_ marks: any AxisMark...) -> _AxisParts { _AxisParts(marks.flatMap(\._parts)) }
    public static func buildIf<M: AxisMark>(_ mark: M?) -> M? { mark }
    public static func buildEither<M: AxisMark>(first: M) -> _AxisParts { _AxisParts(first._parts) }
    public static func buildEither<M: AxisMark>(second: M) -> _AxisParts { _AxisParts(second._parts) }
    public static func buildLimitedAvailability<M: AxisMark>(_ mark: M) -> _AxisParts { _AxisParts(mark._parts) }
}

public struct AxisGridLine: AxisMark {
    public let _parts: [_AxisPart]
    public init(centered: Bool? = nil, stroke: StrokeStyle? = nil) {
        _parts = [_AxisPart(kind: .line, isCentered: centered, stroke: stroke)]
    }
}
public struct AxisTick: AxisMark {
    public let _parts: [_AxisPart]
    public struct Length: ExpressibleByIntegerLiteral, ExpressibleByFloatLiteral {
        let points: CGFloat?
        public static let automatic = Self(points: nil), label = Self(points: nil), longestLabel = Self(points: nil)
        init(points: CGFloat?) { self.points = points }
        public init(integerLiteral value: Int) { points = CGFloat(value) }
        public init(floatLiteral value: Double) { points = CGFloat(value) }
    }
    public init(centered: Bool? = nil, length: Length = .automatic, stroke: StrokeStyle? = nil) {
        _parts = [_AxisPart(kind: .tick(length.points), isCentered: centered, stroke: stroke)]
    }
}
public enum AxisValueLabelCollisionResolution: Sendable {
    case automatic, disabled, truncate
    public static func greedy(minimumSpacing: CGFloat? = nil) -> Self { .automatic }
    public static var greedy: Self { .automatic }
}
public enum AxisValueLabelOrientation: Sendable {
    case automatic, horizontal, vertical, verticalReversed
}
public struct AxisValueLabel<Content: View>: AxisMark {
    public let _parts: [_AxisPart]
    private init(_ content: AnyView?, _ centered: Bool?, _ text: @escaping (_Plotted) -> String? = { _ in nil }) {
        _parts = [_AxisPart(kind: .label(content, text), isCentered: centered)]
    }
    public init(
        centered: Bool? = nil, anchor: UnitPoint? = nil, multiLabelAlignment: Alignment? = nil,
        collisionResolution: AxisValueLabelCollisionResolution = .automatic, offsetsMarks: Bool? = nil,
        orientation: AxisValueLabelOrientation = .automatic, horizontalSpacing: CGFloat? = nil,
        verticalSpacing: CGFloat? = nil, @ViewBuilder content: () -> Content
    ) { self.init(AnyView(content()), centered) }
}
extension AxisValueLabel where Content == Text {
    public init(
        centered: Bool? = nil, anchor: UnitPoint? = nil, multiLabelAlignment: Alignment? = nil,
        collisionResolution: AxisValueLabelCollisionResolution = .automatic, offsetsMarks: Bool? = nil,
        orientation: AxisValueLabelOrientation = .automatic, horizontalSpacing: CGFloat? = nil,
        verticalSpacing: CGFloat? = nil
    ) { self.init(nil, centered) }
    @_disfavoredOverload public init<S: StringProtocol>(
        _ text: S, centered: Bool? = nil, anchor: UnitPoint? = nil,
        collisionResolution: AxisValueLabelCollisionResolution = .automatic,
        orientation: AxisValueLabelOrientation = .automatic
    ) { self.init(AnyView(Text(text)), centered) }
    public init(
        _ text: LocalizedStringKey, centered: Bool? = nil, anchor: UnitPoint? = nil,
        collisionResolution: AxisValueLabelCollisionResolution = .automatic,
        orientation: AxisValueLabelOrientation = .automatic
    ) { self.init(AnyView(Text(text)), centered) }
    public init<F: FormatStyle>(
        format: F, centered: Bool? = nil, anchor: UnitPoint? = nil, multiLabelAlignment: Alignment? = nil,
        collisionResolution: AxisValueLabelCollisionResolution = .automatic, offsetsMarks: Bool? = nil,
        orientation: AxisValueLabelOrientation = .automatic, horizontalSpacing: CGFloat? = nil,
        verticalSpacing: CGFloat? = nil
    ) where F.FormatInput: Plottable, F.FormatOutput == String {
        self.init(nil, centered) { F.FormatInput.from($0).map { format.format($0) } }
    }
}

public struct AxisMarkValues {
    enum Kind {
        case automatic(Int), step(Double), dates(Calendar.Component, Int), given([_Plotted])
    }
    let kind: Kind
    public static let automatic = Self(kind: .automatic(5))
    public static func automatic(
        desiredCount: Int? = nil, roundLowerBound: Bool? = nil, roundUpperBound: Bool? = nil
    ) -> Self { Self(kind: .automatic(desiredCount ?? 5)) }
    public static func automatic<P: Plottable>(
        minimumStride: P, desiredCount: Int? = nil, roundLowerBound: Bool? = nil, roundUpperBound: Bool? = nil
    ) -> Self { Self(kind: .automatic(desiredCount ?? 5)) }
    public static func stride<P: Plottable>(
        by step: P, roundLowerBound: Bool? = nil, roundUpperBound: Bool? = nil
    ) -> Self { Self(kind: .step(step.plotted.number ?? 1)) }
    public static func stride(
        by unit: Calendar.Component, count: Int = 1, roundLowerBound: Bool? = nil, roundUpperBound: Bool? = nil,
        calendar: Calendar? = nil
    ) -> Self { Self(kind: .dates(unit, count)) }
}
public struct AxisMarkPosition: Sendable, Equatable {
    enum Kind { case automatic, leading, trailing, top, bottom }
    let kind: Kind
    public static let automatic = Self(kind: .automatic), leading = Self(kind: .leading)
    public static let trailing = Self(kind: .trailing), top = Self(kind: .top), bottom = Self(kind: .bottom)
}
public struct AxisMarkPreset: Sendable {
    public static let automatic = Self(), inset = Self(), extended = Self(), aligned = Self()
}

@MainActor @preconcurrency public protocol AxisContent { var _axes: [_Axis] { get } }
public struct _Axis {
    var position = AxisMarkPosition.automatic, values = AxisMarkValues.automatic
    /// Nil shows what an axis has if the app says nothing.
    var parts: ((AxisValue) -> [_AxisPart])?
    var stroke: StrokeStyle?
}
public struct _Axes: AxisContent { public let _axes: [_Axis] }
extension Optional: AxisContent where Wrapped: AxisContent {
    public var _axes: [_Axis] { self?._axes ?? [] }
}
@resultBuilder @MainActor @preconcurrency public enum AxisContentBuilder {
    public static func buildExpression<A: AxisContent>(_ axis: A) -> A { axis }
    public static func buildBlock(_ axes: any AxisContent...) -> _Axes { _Axes(_axes: axes.flatMap(\._axes)) }
    public static func buildIf<A: AxisContent>(_ axis: A?) -> A? { axis }
    public static func buildEither<A: AxisContent>(first: A) -> _Axes { _Axes(_axes: first._axes) }
    public static func buildEither<A: AxisContent>(second: A) -> _Axes { _Axes(_axes: second._axes) }
    public static func buildLimitedAvailability<A: AxisContent>(_ axis: A) -> _Axes { _Axes(_axes: axis._axes) }
}
public struct AxisMarks<Content: AxisMark>: AxisContent {
    public let _axes: [_Axis]
    public init(
        preset: AxisMarkPreset = .automatic, position: AxisMarkPosition = .automatic,
        values: AxisMarkValues = .automatic, @AxisMarkBuilder content: @escaping (AxisValue) -> Content
    ) { _axes = [_Axis(position: position, values: values) { content($0)._parts }] }
    public init(
        preset: AxisMarkPreset = .automatic, position: AxisMarkPosition = .automatic,
        values: AxisMarkValues = .automatic, @AxisMarkBuilder content: @escaping () -> Content
    ) { _axes = [_Axis(position: position, values: values) { _ in content()._parts }] }
    public init<P: Plottable>(
        preset: AxisMarkPreset = .automatic, position: AxisMarkPosition = .automatic, values: [P],
        @AxisMarkBuilder content: @escaping (AxisValue) -> Content
    ) {
        let values = AxisMarkValues(kind: .given(values.map(\.plotted)))
        _axes = [_Axis(position: position, values: values) { content($0)._parts }]
    }
    public init<P: Plottable>(
        preset: AxisMarkPreset = .automatic, position: AxisMarkPosition = .automatic, values: [P],
        @AxisMarkBuilder content: @escaping () -> Content
    ) {
        let values = AxisMarkValues(kind: .given(values.map(\.plotted)))
        _axes = [_Axis(position: position, values: values) { _ in content()._parts }]
    }
}
extension AxisMarks where Content == _AxisParts {
    public init(
        preset: AxisMarkPreset = .automatic, position: AxisMarkPosition = .automatic,
        values: AxisMarkValues = .automatic, stroke: StrokeStyle? = nil
    ) { _axes = [_Axis(position: position, values: values, stroke: stroke)] }
    public init<P: Plottable>(
        preset: AxisMarkPreset = .automatic, position: AxisMarkPosition = .automatic, values: [P],
        stroke: StrokeStyle? = nil
    ) {
        let values = AxisMarkValues(kind: .given(values.map(\.plotted)))
        _axes = [_Axis(position: position, values: values, stroke: stroke)]
    }
    public init<F: FormatStyle>(
        preset: AxisMarkPreset = .automatic, position: AxisMarkPosition = .automatic, format: F,
        values: AxisMarkValues = .automatic, stroke: StrokeStyle? = nil
    ) where F.FormatInput: Plottable, F.FormatOutput == String {
        _axes = [
            _Axis(position: position, values: values) { _ in
                AxisGridLine(stroke: stroke)._parts + AxisTick(stroke: stroke)._parts
                    + AxisValueLabel(format: format)._parts
            }
        ]
    }
    public init<P: Plottable, F: FormatStyle>(
        preset: AxisMarkPreset = .automatic, position: AxisMarkPosition = .automatic, format: F, values: [P],
        stroke: StrokeStyle? = nil
    ) where F.FormatInput: Plottable, F.FormatOutput == String {
        self.init(
            position: position, format: format, values: AxisMarkValues(kind: .given(values.map(\.plotted))),
            stroke: stroke)
    }
}
