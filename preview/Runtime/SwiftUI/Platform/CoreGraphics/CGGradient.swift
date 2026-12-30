public struct CGGradientDrawingOptions: OptionSet, Sendable {
    public let rawValue: UInt32
    public init(rawValue: UInt32) { self.rawValue = rawValue }
    public static let drawsBeforeStartLocation = Self(rawValue: 1), drawsAfterEndLocation = Self(rawValue: 2)
}

public final class CGGradient: @unchecked Sendable {
    let stops: [GradientFill.Stop]
    /// Without locations the colors are spread evenly.
    public init?(colorsSpace: CGColorSpace?, colors: CFArray, locations: UnsafePointer<CGFloat>?) {
        let colors = (0..<colors.count).compactMap { colors.object(at: $0) as? CGColor }
        guard !colors.isEmpty else { return nil }
        stops = colors.enumerated().map { i, color in
            .init(color.rgba, locations.map { Double($0[i]) } ?? Double(i) / Double(max(1, colors.count - 1)))
        }
    }
    public init?(
        colorSpace: CGColorSpace, colorComponents: UnsafePointer<CGFloat>, locations: UnsafePointer<CGFloat>?,
        count: Int
    ) {
        let size = colorSpace.numberOfComponents + 1
        stops = (0..<count).compactMap { i in
            let parts = (0..<size).map { colorComponents[i * size + $0] }
            return CGColor.color(parts, colorSpace).map {
                .init($0, locations.map { Double($0[i]) } ?? Double(i) / Double(max(1, count - 1)))
            }
        }
    }
}
