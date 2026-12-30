import Layers

public struct UnitCurve: Hashable, Sendable {
    private enum Kind: Hashable { case bezier(Double, Double, Double, Double), circularIn, circularOut, circularInOut }
    private let kind: Kind
    public static let linear = Self(kind: .bezier(0, 0, 1, 1)), easeIn = Self(kind: .bezier(0.42, 0, 1, 1)),
        easeOut = Self(kind: .bezier(0, 0, 0.58, 1)), easeInOut = Self(kind: .bezier(0.42, 0, 0.58, 1)),
        circularEaseIn = Self(kind: .circularIn), circularEaseOut = Self(kind: .circularOut),
        circularEaseInOut = Self(kind: .circularInOut)
    public static func bezier(startControlPoint a: UnitPoint, endControlPoint b: UnitPoint) -> Self {
        Self(kind: .bezier(Double(a.x), Double(a.y), Double(b.x), Double(b.y)))
    }
    public func value(at progress: Double) -> Double {
        let x = min(1, max(0, progress))
        switch kind {
        case .bezier(let a, let b, let c, let d):
            return x == 0 || x == 1 ? x : Timing(.bezier(a, b, c, d), duration: 1).progress(at: x)
        case .circularIn: return 1 - (1 - x * x).squareRoot()
        case .circularOut: return (1 - (1 - x) * (1 - x)).squareRoot()
        case .circularInOut:
            return x < 0.5
                ? (1 - (1 - 4 * x * x).squareRoot()) / 2 : (1 + (1 - 4 * (1 - x) * (1 - x)).squareRoot()) / 2
        }
    }
    public func velocity(at progress: Double) -> Double {
        let (a, b) = (max(0, progress - 0.0005), min(1, progress + 0.0005))
        return (value(at: b) - value(at: a)) / (b - a)
    }
}
