import SwiftUI
import simd

/// The vectors, matrices and quaternions of `simd`, in thousandths.
func show(_ n: [Double]) -> String { n.map { String(Int(($0 * 1000).rounded())) }.joined(separator: " ") }
func turns() -> [String] {
    let a = simd_quatd(angle: 1, axis: normalize([1, 2, 3]))
    let b = simd_quatd(angle: 2.5, axis: [0, 0, 1])
    let m = simd_double3x3(a)
    let c = a * b
    var d = simd_double4x4(diagonal: [2, 3, 4, 1])
    d[3][0] = 5
    d[2][3] = 0.5
    let v = a.act([1, 0, 0])
    let i = m.inverse * SIMD3(1, 2, 3)
    let s = simd_slerp(a, b, 0.3)
    let f = simd_quatd(from: [1, 0, 0], to: normalize([1, 1, 0]))
    let back = simd_quatd(simd_double3x3(b))
    let p = (simd_double4x4(b) * d).inverse * SIMD4(1, 1, 1, 1)
    return [
        show([c.vector.x, c.vector.y, c.vector.z, c.vector.w]), show([v.x, v.y, v.z]), show([i.x, i.y, i.z]),
        show([s.vector.x, s.vector.y, s.vector.z, s.vector.w]), show([f.angle, f.axis.z]),
        show([back.angle, back.axis.z]), show([p.x, p.y, p.z, p.w]), show([b.inverse.imag.z, a.length]),
        show((simd_abs(SIMD4(-1.0, 2, -3, 0))).indices.map { simd_abs(SIMD4(-1.0, 2, -3, 0))[$0] }),
    ]
}

/// A modifier that is given an animation of its own.
struct Shifted: ViewModifier {
    let by: CGFloat
    func body(content: Content) -> some View { content.offset(x: by) }
}

struct TurnsView: View {
    @State private var isMoved = false
    var body: some View {
        VStack {
            ForEach(turns(), id: \.self) { Text($0) }
            Button("Shift") { isMoved.toggle() }.modifier(
                Shifted(by: isMoved ? 40 : 0).animation(.linear(duration: 0.2)))
        }
    }
}

#Preview { TurnsView() }
