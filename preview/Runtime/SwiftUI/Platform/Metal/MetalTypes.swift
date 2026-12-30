// The numbers of these enums go to the page. Keep them in the order of the lists in Web/loader/meshes.js.

public enum MTLPrimitiveType: UInt, Sendable { case point, line, lineStrip, triangle, triangleStrip }
public enum MTLCompareFunction: UInt, Sendable {
    case never, less, equal, lessEqual, greater, notEqual, greaterEqual, always
}
public enum MTLCullMode: UInt, Sendable { case none, front, back }
public enum MTLWinding: UInt, Sendable { case clockwise, counterClockwise }
public enum MTLBlendFactor: UInt, Sendable {
    case zero, one, sourceColor, oneMinusSourceColor, sourceAlpha, oneMinusSourceAlpha, destinationColor
    case oneMinusDestinationColor, destinationAlpha, oneMinusDestinationAlpha, sourceAlphaSaturated
}

public enum MTLIndexType: UInt, Sendable { case uint16, uint32 }
public enum MTLLoadAction: UInt, Sendable { case dontCare, load, clear }
public enum MTLStoreAction: UInt, Sendable { case dontCare, store, multisampleResolve, storeAndMultisampleResolve }
/// The browser chooses the order of the colors, so there is one color format under its usual name.
public enum MTLPixelFormat: UInt, Sendable { case invalid, bgra8Unorm, depth32Float }
public enum MTLFunctionType: UInt, Sendable { case vertex, fragment }

public struct MTLResourceOptions: OptionSet, Sendable {
    public let rawValue: UInt
    public init(rawValue: UInt) { self.rawValue = rawValue }
    public static let storageModeShared: MTLResourceOptions = [],
        cpuCacheModeWriteCombined = MTLResourceOptions(rawValue: 1)
}

public struct MTLClearColor: Sendable {
    public var red, green, blue, alpha: Double
    public init() { (red, green, blue, alpha) = (0, 0, 0, 1) }
    public init(red: Double, green: Double, blue: Double, alpha: Double) {
        (self.red, self.green, self.blue, self.alpha) = (red, green, blue, alpha)
    }
}
public func MTLClearColorMake(_ red: Double, _ green: Double, _ blue: Double, _ alpha: Double) -> MTLClearColor {
    MTLClearColor(red: red, green: green, blue: blue, alpha: alpha)
}

/// What went wrong while making something for the graphics processor.
struct MetalFailure: LocalizedError {
    var errorDescription: String?
    init(_ message: String) { errorDescription = message }
}
