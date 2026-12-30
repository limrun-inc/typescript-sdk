public typealias simd_float4x4 = _Matrix4<Float>
public typealias float4x4 = simd_float4x4
public typealias matrix_float4x4 = simd_float4x4
public typealias simd_double4x4 = _Matrix4<Double>
public typealias double4x4 = simd_double4x4
public typealias matrix_double4x4 = simd_double4x4
public typealias simd_float3x3 = _Matrix3<Float>
public typealias float3x3 = simd_float3x3
public typealias matrix_float3x3 = simd_float3x3
public typealias simd_double3x3 = _Matrix3<Double>
public typealias double3x3 = simd_double3x3
public typealias matrix_double3x3 = simd_double3x3

/// Four columns of four numbers, as shaders have them in memory.
public struct _Matrix4<Number: BinaryFloatingPoint & SIMDScalar & Sendable>: Equatable, Sendable {
    public var columns: (SIMD4<Number>, SIMD4<Number>, SIMD4<Number>, SIMD4<Number>)

    public init() { self.init(diagonal: .zero) }
    public init(columns: (SIMD4<Number>, SIMD4<Number>, SIMD4<Number>, SIMD4<Number>)) { self.columns = columns }
    public init(_ a: SIMD4<Number>, _ b: SIMD4<Number>, _ c: SIMD4<Number>, _ d: SIMD4<Number>) {
        columns = (a, b, c, d)
    }
    public init(_ columns: [SIMD4<Number>]) { self.init(columns[0], columns[1], columns[2], columns[3]) }
    public init(rows: [SIMD4<Number>]) { self = Self(rows).transpose }
    public init(_ number: Number) { self.init(diagonal: SIMD4(repeating: number)) }
    public init(diagonal d: SIMD4<Number>) {
        columns = (SIMD4(d.x, 0, 0, 0), SIMD4(0, d.y, 0, 0), SIMD4(0, 0, d.z, 0), SIMD4(0, 0, 0, d.w))
    }

    public subscript(column: Int) -> SIMD4<Number> {
        get {
            switch column {
            case 0: columns.0
            case 1: columns.1
            case 2: columns.2
            default: columns.3
            }
        }
        set {
            switch column {
            case 0: columns.0 = newValue
            case 1: columns.1 = newValue
            case 2: columns.2 = newValue
            default: columns.3 = newValue
            }
        }
    }
    public subscript(column: Int, row: Int) -> Number {
        get { self[column][row] }
        set { self[column][row] = newValue }
    }

    public var transpose: Self {
        var m = self
        for c in 0..<4 { for r in 0..<4 { m[c, r] = self[r, c] } }
        return m
    }
    public var determinant: Number { reduced().determinant }
    /// A matrix without an inverse gives numbers that are not finite.
    public var inverse: Self { reduced().inverse }

    /// Turns the matrix into the identity row by row, and does the same to an identity, which becomes the inverse.
    private func reduced() -> (inverse: Self, determinant: Number) {
        // Rows are easier to work with. The inverse of the transpose is the transpose of the inverse.
        var (m, n, determinant) = (transpose, Self(diagonal: .one), Number(1))
        for i in 0..<4 {
            let best = (i..<4).max { abs(m[$0][i]) < abs(m[$1][i]) }!
            if best != i {
                (m[i], m[best]) = (m[best], m[i])
                (n[i], n[best]) = (n[best], n[i])
                determinant = -determinant
            }
            let k = m[i][i]
            determinant *= k
            m[i] /= k
            n[i] /= k
            for j in 0..<4 where j != i {
                let share = m[j][i]
                m[j] -= m[i] * share
                n[j] -= n[i] * share
            }
        }
        return (n.transpose, determinant)
    }

    public static func == (a: Self, b: Self) -> Bool { a.columns == b.columns }
    public static func * (m: Self, v: SIMD4<Number>) -> SIMD4<Number> {
        let first = m.columns.0 * v.x + m.columns.1 * v.y
        return first + m.columns.2 * v.z + m.columns.3 * v.w
    }
    public static func * (a: Self, b: Self) -> Self {
        Self(a * b.columns.0, a * b.columns.1, a * b.columns.2, a * b.columns.3)
    }
    public static func * (m: Self, k: Number) -> Self {
        Self(m.columns.0 * k, m.columns.1 * k, m.columns.2 * k, m.columns.3 * k)
    }
    public static func * (k: Number, m: Self) -> Self { m * k }
    public static func *= (a: inout Self, b: Self) { a = a * b }
}

/// Three columns of three numbers. Each takes the space of four.
public struct _Matrix3<Number: BinaryFloatingPoint & SIMDScalar & Sendable>: Equatable, Sendable {
    public var columns: (SIMD3<Number>, SIMD3<Number>, SIMD3<Number>)

    public init() { self.init(diagonal: .zero) }
    public init(columns: (SIMD3<Number>, SIMD3<Number>, SIMD3<Number>)) { self.columns = columns }
    public init(_ a: SIMD3<Number>, _ b: SIMD3<Number>, _ c: SIMD3<Number>) { columns = (a, b, c) }
    public init(diagonal d: SIMD3<Number>) {
        columns = (SIMD3(d.x, 0, 0), SIMD3(0, d.y, 0), SIMD3(0, 0, d.z))
    }
    public var transpose: Self {
        let (a, b, c) = columns
        return Self(SIMD3(a.x, b.x, c.x), SIMD3(a.y, b.y, c.y), SIMD3(a.z, b.z, c.z))
    }
    public var inverse: Self {
        let (a, b, c) = columns
        let (d, e, f) = (cross(b, c), cross(c, a), cross(a, b))
        return Self(d / dot(a, d), e / dot(a, d), f / dot(a, d)).transpose
    }
    public subscript(column: Int) -> SIMD3<Number> {
        get { column == 0 ? columns.0 : column == 1 ? columns.1 : columns.2 }
        set {
            switch column {
            case 0: columns.0 = newValue
            case 1: columns.1 = newValue
            default: columns.2 = newValue
            }
        }
    }
    public subscript(column: Int, row: Int) -> Number {
        get { self[column][row] }
        set { self[column][row] = newValue }
    }
    public static func == (a: Self, b: Self) -> Bool { a.columns == b.columns }
    public static func * (m: Self, v: SIMD3<Number>) -> SIMD3<Number> {
        m.columns.0 * v.x + m.columns.1 * v.y + m.columns.2 * v.z
    }
    public static func * (a: Self, b: Self) -> Self {
        Self(a * b.columns.0, a * b.columns.1, a * b.columns.2)
    }
}

public let matrix_identity_float4x4 = simd_float4x4(diagonal: .one)
public let matrix_identity_float3x3 = simd_float3x3(diagonal: .one)
public let matrix_identity_double4x4 = simd_double4x4(diagonal: .one)
public let matrix_identity_double3x3 = simd_double3x3(diagonal: .one)

public func simd_mul<N>(_ m: _Matrix4<N>, _ v: SIMD4<N>) -> SIMD4<N> { m * v }
public func simd_mul<N>(_ a: _Matrix4<N>, _ b: _Matrix4<N>) -> _Matrix4<N> { a * b }
public func simd_mul<N>(_ m: _Matrix3<N>, _ v: SIMD3<N>) -> SIMD3<N> { m * v }
public func simd_mul<N>(_ a: _Matrix3<N>, _ b: _Matrix3<N>) -> _Matrix3<N> { a * b }
public func simd_inverse<N>(_ m: _Matrix4<N>) -> _Matrix4<N> { m.inverse }
public func simd_transpose<N>(_ m: _Matrix4<N>) -> _Matrix4<N> { m.transpose }
