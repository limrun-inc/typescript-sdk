public typealias simd_float2 = SIMD2<Float>
public typealias simd_float3 = SIMD3<Float>
public typealias simd_float4 = SIMD4<Float>
public typealias simd_double2 = SIMD2<Double>
public typealias simd_double3 = SIMD3<Double>
public typealias simd_double4 = SIMD4<Double>
public typealias vector_float2 = SIMD2<Float>
public typealias vector_float3 = SIMD3<Float>
public typealias vector_float4 = SIMD4<Float>
public typealias simd_int2 = SIMD2<Int32>
public typealias simd_int3 = SIMD3<Int32>
public typealias simd_int4 = SIMD4<Int32>
public typealias simd_uint2 = SIMD2<UInt32>
public typealias simd_uint3 = SIMD3<UInt32>
public typealias simd_uint4 = SIMD4<UInt32>

public func dot<V: SIMD>(_ a: V, _ b: V) -> V.Scalar where V.Scalar: FloatingPoint { (a * b).sum() }
public func length<V: SIMD>(_ v: V) -> V.Scalar where V.Scalar: FloatingPoint { dot(v, v).squareRoot() }
public func length_squared<V: SIMD>(_ v: V) -> V.Scalar where V.Scalar: FloatingPoint { dot(v, v) }
public func distance<V: SIMD>(_ a: V, _ b: V) -> V.Scalar where V.Scalar: FloatingPoint { length(a - b) }
public func normalize<V: SIMD>(_ v: V) -> V where V.Scalar: FloatingPoint { v / length(v) }
public func mix<V: SIMD>(_ a: V, _ b: V, t: V.Scalar) -> V where V.Scalar: FloatingPoint { a + (b - a) * t }
public func reflect<V: SIMD>(_ v: V, n: V) -> V where V.Scalar: FloatingPoint { v - n * (2 * dot(n, v)) }
public func cross<S: FloatingPoint>(_ a: SIMD3<S>, _ b: SIMD3<S>) -> SIMD3<S> {
    // In steps, which the compiler finds easier.
    let first = SIMD3(a.y * b.z, a.z * b.x, a.x * b.y)
    return first - SIMD3(a.z * b.y, a.x * b.z, a.y * b.x)
}

public func simd_dot<V: SIMD>(_ a: V, _ b: V) -> V.Scalar where V.Scalar: FloatingPoint { dot(a, b) }
public func simd_length<V: SIMD>(_ v: V) -> V.Scalar where V.Scalar: FloatingPoint { length(v) }
public func simd_distance<V: SIMD>(_ a: V, _ b: V) -> V.Scalar where V.Scalar: FloatingPoint { distance(a, b) }
public func simd_normalize<V: SIMD>(_ v: V) -> V where V.Scalar: FloatingPoint { normalize(v) }
public func simd_cross<S: FloatingPoint>(_ a: SIMD3<S>, _ b: SIMD3<S>) -> SIMD3<S> { cross(a, b) }
public func simd_mix<V: SIMD>(_ a: V, _ b: V, _ t: V) -> V where V.Scalar: FloatingPoint { a + (b - a) * t }
public func simd_abs<V: SIMD>(_ v: V) -> V where V.Scalar: FloatingPoint {
    v.replacing(with: -v, where: v .< V(repeating: 0))
}

extension SIMD {
    /// The result of a function for each number.
    fileprivate func each(_ f: (Scalar) -> Scalar) -> Self {
        var new = self
        for i in indices { new[i] = f(self[i]) }
        return new
    }
}
// One for each type, because the compiler finds `sin` of a plain number ambiguous beside a generic one.
public func sin(_ v: SIMD2<Float>) -> SIMD2<Float> { v.each { sin($0) } }
public func sin(_ v: SIMD3<Float>) -> SIMD3<Float> { v.each { sin($0) } }
public func sin(_ v: SIMD4<Float>) -> SIMD4<Float> { v.each { sin($0) } }
public func sin(_ v: SIMD8<Float>) -> SIMD8<Float> { v.each { sin($0) } }
public func sin(_ v: SIMD16<Float>) -> SIMD16<Float> { v.each { sin($0) } }
public func sin(_ v: SIMD2<Double>) -> SIMD2<Double> { v.each { sin($0) } }
public func sin(_ v: SIMD3<Double>) -> SIMD3<Double> { v.each { sin($0) } }
public func sin(_ v: SIMD4<Double>) -> SIMD4<Double> { v.each { sin($0) } }
public func sin(_ v: SIMD8<Double>) -> SIMD8<Double> { v.each { sin($0) } }
public func sin(_ v: SIMD16<Double>) -> SIMD16<Double> { v.each { sin($0) } }
public func cos(_ v: SIMD2<Float>) -> SIMD2<Float> { v.each { cos($0) } }
public func cos(_ v: SIMD3<Float>) -> SIMD3<Float> { v.each { cos($0) } }
public func cos(_ v: SIMD4<Float>) -> SIMD4<Float> { v.each { cos($0) } }
public func cos(_ v: SIMD8<Float>) -> SIMD8<Float> { v.each { cos($0) } }
public func cos(_ v: SIMD16<Float>) -> SIMD16<Float> { v.each { cos($0) } }
public func cos(_ v: SIMD2<Double>) -> SIMD2<Double> { v.each { cos($0) } }
public func cos(_ v: SIMD3<Double>) -> SIMD3<Double> { v.each { cos($0) } }
public func cos(_ v: SIMD4<Double>) -> SIMD4<Double> { v.each { cos($0) } }
public func cos(_ v: SIMD8<Double>) -> SIMD8<Double> { v.each { cos($0) } }
public func cos(_ v: SIMD16<Double>) -> SIMD16<Double> { v.each { cos($0) } }
