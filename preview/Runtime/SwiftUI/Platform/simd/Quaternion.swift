import Foundation

public typealias simd_quatf = _Quaternion<Float>
public typealias simd_quatd = _Quaternion<Double>

/// A turn in space: three imaginary numbers and a real one.
public struct _Quaternion<Number: BinaryFloatingPoint & SIMDScalar & Sendable>: Equatable, Sendable {
    public var vector: SIMD4<Number>

    public init() { vector = .zero }
    public init(vector: SIMD4<Number>) { self.vector = vector }
    public init(ix: Number, iy: Number, iz: Number, r: Number) { vector = SIMD4(ix, iy, iz, r) }
    public init(real: Number, imag: SIMD3<Number>) { vector = SIMD4(imag, real) }
    public init(angle: Number, axis: SIMD3<Number>) {
        let half = Double(angle) / 2
        self.init(real: Number(cos(half)), imag: axis * Number(sin(half)))
    }
    /// The shortest turn from one direction to another. Both have the length 1.
    public init(from: SIMD3<Number>, to: SIMD3<Number>) {
        let real = 1 + dot(from, to)
        guard real > Number.ulpOfOne else {
            // Straight back: any axis across does.
            let side = abs(from.x) < abs(from.z) ? SIMD3<Number>(1, 0, 0) : SIMD3<Number>(0, 0, 1)
            self.init(real: 0, imag: normalize(cross(from, side)))
            return
        }
        self = Self(real: real, imag: cross(from, to)).normalized
    }
    public init(_ m: _Matrix3<Number>) {
        // Starts from the largest of the four numbers, so that nothing gets divided by almost zero.
        let (x, y, z) = (m[0][0], m[1][1], m[2][2])
        var v = SIMD4<Number>.zero
        if x + y + z > 0 {
            v = SIMD4(m[1][2] - m[2][1], m[2][0] - m[0][2], m[0][1] - m[1][0], 1 + x + y + z)
        } else if x >= y, x >= z {
            v = SIMD4(1 + x - y - z, m[0][1] + m[1][0], m[2][0] + m[0][2], m[1][2] - m[2][1])
        } else if y >= z {
            v = SIMD4(m[0][1] + m[1][0], 1 + y - x - z, m[1][2] + m[2][1], m[2][0] - m[0][2])
        } else {
            v = SIMD4(m[2][0] + m[0][2], m[1][2] + m[2][1], 1 + z - x - y, m[0][1] - m[1][0])
        }
        vector = normalize(v)
    }
    public init(_ m: _Matrix4<Number>) {
        func top(_ c: SIMD4<Number>) -> SIMD3<Number> { SIMD3(c.x, c.y, c.z) }
        self.init(_Matrix3(top(m.columns.0), top(m.columns.1), top(m.columns.2)))
    }

    public var real: Number {
        get { vector.w }
        set { vector.w = newValue }
    }
    public var imag: SIMD3<Number> {
        get { SIMD3(vector.x, vector.y, vector.z) }
        set { vector = SIMD4(newValue, real) }
    }
    public var angle: Number { Number(2 * atan2(Double(simd_length(imag)), Double(real))) }
    public var axis: SIMD3<Number> { normalize(imag) }
    public var length: Number { simd_length(vector) }
    public var normalized: Self { Self(vector: vector / length) }
    public var conjugate: Self { Self(real: real, imag: -imag) }
    public var inverse: Self { Self(vector: conjugate.vector / dot(vector, vector)) }
    public func act(_ v: SIMD3<Number>) -> SIMD3<Number> {
        let t = cross(imag, v) * 2
        return v + t * real + cross(imag, t)
    }

    public static func + (a: Self, b: Self) -> Self { Self(vector: a.vector + b.vector) }
    public static func - (a: Self, b: Self) -> Self { Self(vector: a.vector - b.vector) }
    public static prefix func - (a: Self) -> Self { Self(vector: -a.vector) }
    public static func * (a: Self, b: Self) -> Self {
        let imag = b.imag * a.real + a.imag * b.real
        return Self(real: a.real * b.real - dot(a.imag, b.imag), imag: imag + cross(a.imag, b.imag))
    }
    public static func * (a: Self, k: Number) -> Self { Self(vector: a.vector * k) }
    public static func * (k: Number, a: Self) -> Self { a * k }
    public static func / (a: Self, k: Number) -> Self { Self(vector: a.vector / k) }
    public static func *= (a: inout Self, b: Self) { a = a * b }
    public static func *= (a: inout Self, k: Number) { a = a * k }
}

extension _Matrix3 {
    public init(_ turn: _Quaternion<Number>) {
        self.init(turn.act(SIMD3(1, 0, 0)), turn.act(SIMD3(0, 1, 0)), turn.act(SIMD3(0, 0, 1)))
    }
}
extension _Matrix4 {
    public init(_ turn: _Quaternion<Number>) {
        let m = _Matrix3(turn)
        self.init(SIMD4(m[0], 0), SIMD4(m[1], 0), SIMD4(m[2], 0), SIMD4(0, 0, 0, 1))
    }
}

/// The turn between two others, the short way round.
public func simd_slerp<N>(_ a: _Quaternion<N>, _ b: _Quaternion<N>, _ t: N) -> _Quaternion<N> {
    let share = Double(dot(a.vector, b.vector))
    let end = share < 0 ? -b : b
    let angle = acos(min(abs(share), 1))
    // The two are the same turn, or so close that a straight line will do.
    guard angle > 1e-4 else { return (a + (end - a) * t).normalized }
    let (from, to) = (sin((1 - Double(t)) * angle) / sin(angle), sin(Double(t) * angle) / sin(angle))
    return a * N(from) + end * N(to)
}
public func simd_normalize<N>(_ q: _Quaternion<N>) -> _Quaternion<N> { q.normalized }
public func simd_inverse<N>(_ q: _Quaternion<N>) -> _Quaternion<N> { q.inverse }
public func simd_act<N>(_ q: _Quaternion<N>, _ v: SIMD3<N>) -> SIMD3<N> { q.act(v) }
