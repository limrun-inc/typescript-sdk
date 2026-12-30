public struct UnitPoint: Hashable, Sendable {
    public var x, y: CGFloat
    public init(x: CGFloat, y: CGFloat) {
        self.x = x
        self.y = y
    }
    public init() {
        x = 0
        y = 0
    }
    public static let zero = UnitPoint(x: 0, y: 0), center = UnitPoint(x: 0.5, y: 0.5),
        leading = UnitPoint(x: 0, y: 0.5), trailing = UnitPoint(x: 1, y: 0.5)
    public static let top = UnitPoint(x: 0.5, y: 0), bottom = UnitPoint(x: 0.5, y: 1),
        topLeading = UnitPoint(x: 0, y: 0), topTrailing = UnitPoint(x: 1, y: 0)
    public static let bottomLeading = UnitPoint(x: 0, y: 1), bottomTrailing = UnitPoint(x: 1, y: 1)
    var point: CGPoint { CGPoint(x: x, y: y) }
}

public struct Angle: Hashable, Comparable, Sendable {
    public var radians: Double
    public var degrees: Double {
        get { radians * 180 / .pi }
        set { radians = newValue * .pi / 180 }
    }
    public init() { radians = 0 }
    public init(radians: Double) { self.radians = radians }
    public init(degrees: Double) { radians = degrees * .pi / 180 }
    public static func degrees(_ d: Double) -> Angle { .init(degrees: d) }
    public static func radians(_ r: Double) -> Angle { .init(radians: r) }
    public static let zero = Angle()
    public static func < (a: Angle, b: Angle) -> Bool { a.radians < b.radians }
    public static func + (a: Angle, b: Angle) -> Angle { .radians(a.radians + b.radians) }
    public static func - (a: Angle, b: Angle) -> Angle { .radians(a.radians - b.radians) }
    public static func * (a: Angle, b: Double) -> Angle { .radians(a.radians * b) }
    public static func / (a: Angle, b: Double) -> Angle { .radians(a.radians / b) }
    public static func += (a: inout Angle, b: Angle) { a = a + b }
    public static func -= (a: inout Angle, b: Angle) { a = a - b }
    public static func *= (a: inout Angle, b: Double) { a = a * b }
    public static func /= (a: inout Angle, b: Double) { a = a / b }
    public static prefix func - (a: Angle) -> Angle { .radians(-a.radians) }
}
