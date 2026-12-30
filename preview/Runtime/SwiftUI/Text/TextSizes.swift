/// How large each style is at each of the twelve text sizes. Specs/Text/TextSizes.md says how this was measured.
extension Font.TextStyle {
    /// Points, and points from one line to the next.
    func size(_ size: DynamicTypeSize) -> (points: CGFloat, line: CGFloat) {
        let (points, lines) = sizes
        return (points[size.step], lines[size.step])
    }
    /// Something other than text that grows with this style: with its lines, to thirds of a point.
    func scaled(_ value: CGFloat, _ size: DynamicTypeSize) -> CGFloat {
        size == .large ? value : (value * self.size(size).line / self.size(.large).line * 3).rounded() / 3
    }

    private var sizes: ([CGFloat], [CGFloat]) {
        switch self {
        case .largeTitle:
            ([31, 32, 33, 34, 36, 38, 40, 44, 48, 52, 56, 60], [38, 39, 40, 41, 43, 46, 48, 52, 57, 61, 66, 70])
        case .title:
            ([25, 26, 27, 28, 30, 32, 34, 38, 43, 48, 53, 58], [31, 32, 33, 34, 36, 38, 41, 46, 51, 57, 61, 68])
        case .title2:
            ([19, 20, 21, 22, 24, 26, 28, 34, 39, 44, 50, 56], [24, 25, 26, 28, 30, 32, 34, 41, 47, 52, 59, 66])
        case .title3:
            ([17, 18, 19, 20, 22, 24, 26, 31, 37, 43, 49, 55], [22, 23, 24, 25, 28, 30, 32, 38, 44, 51, 58, 65])
        case .headline:
            ([14, 15, 16, 17, 19, 21, 23, 28, 33, 40, 47, 53], [19, 20, 21, 22, 24, 26, 29, 34, 40, 48, 51, 62])
        case .subheadline:
            ([12, 13, 14, 15, 17, 19, 21, 25, 30, 36, 42, 49], [16, 18, 19, 20, 22, 24, 26, 31, 36, 43, 50, 58])
        case .body:
            ([14, 15, 16, 17, 19, 21, 23, 28, 33, 40, 47, 53], [19, 20, 21, 22, 24, 26, 29, 34, 40, 48, 56, 62])
        case .callout:
            ([13, 14, 15, 16, 18, 20, 22, 26, 32, 38, 44, 51], [18, 19, 20, 21, 23, 25, 28, 32, 39, 46, 52, 60])
        case .footnote:
            ([12, 12, 12, 13, 15, 17, 19, 23, 27, 33, 38, 44], [16, 16, 16, 18, 20, 22, 24, 29, 33, 40, 46, 52])
        case .caption:
            ([11, 11, 11, 12, 14, 16, 18, 22, 26, 32, 37, 43], [13, 13, 13, 16, 19, 21, 23, 27, 32, 39, 44, 51])
        case .caption2:
            ([11, 11, 11, 11, 13, 15, 17, 20, 24, 29, 34, 40], [13, 13, 13, 13, 18, 20, 22, 25, 29, 35, 41, 48])
        }
    }
}

extension DynamicTypeSize {
    var step: Int { Self.allCases.firstIndex(of: self)! }
}

extension Font {
    /// How it follows the text size that a person chose.
    enum Growth: Hashable, Sendable { case none, style(TextStyle), with(TextStyle) }

    /// Of a size that no style has, but that grows like one.
    static func system(size: CGFloat, weight: Weight, with style: TextStyle) -> Font {
        var font = system(size: size, weight: weight)
        font.growth = .with(style)
        return font
    }

    func at(_ size: DynamicTypeSize) -> Font {
        guard size != .large else { return self }
        var font = self
        switch growth {
        case .none: break
        case .style(let style):
            let (now, usual) = (style.size(size), style.size(.large))
            font.size = now.points
            font.line += now.line - usual.line
        case .with(let style):
            font.size = style.scaled(self.size, size).rounded()
            font.line += font.height - height
        }
        return font
    }
}

@propertyWrapper public struct ScaledMetric<Value: BinaryFloatingPoint>: DynamicProperty, GraphConnected {
    private let value: Value, style: Font.TextStyle, size = Ref(DynamicTypeSize.large)
    public init(wrappedValue: Value) { self.init(wrappedValue: wrappedValue, relativeTo: .body) }
    public init(wrappedValue: Value, relativeTo style: Font.TextStyle) { (value, self.style) = (wrappedValue, style) }
    public var wrappedValue: Value { Value(style.scaled(CGFloat(value), size.v)) }
    func connect(_ ctx: _BuildContext, _ slot: Int) { size.v = ctx.env.dynamicTypeSize }
}

extension View {
    public func dynamicTypeSize(_ s: DynamicTypeSize) -> some View { env { $0.dynamicTypeSize = s } }
    /// Keeps the size inside a range, such as `...DynamicTypeSize.xxxLarge`.
    public func dynamicTypeSize<R: RangeExpression>(_ range: R) -> some View where R.Bound == DynamicTypeSize {
        env {
            let (size, allowed) = ($0.dynamicTypeSize, DynamicTypeSize.allCases.filter(range.contains))
            guard let first = allowed.first, let last = allowed.last else { return }
            $0.dynamicTypeSize = min(max(size, first), last)
        }
    }
}
