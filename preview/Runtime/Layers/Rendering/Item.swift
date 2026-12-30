import Foundation
import Graphics

/// One rectangle to draw. The shaders read the same layout: see CommonShader.swift.
struct Item {
    enum Kind: Int {
        case rounded = 0
        case ellipse, outline, roundedLine, ellipseLine, outlineLine, shadow, glyphs, image
    }
    enum Effect: Int { case shrink = 0, blur, composite, silhouette }
    enum Surface: Int { case frosted = 0, glass, shadow }

    var kind = 0, matrix = Matrix(), rect = CGRect.zero, corners = Corners(0), isSmooth = false
    var color = RGBA.clear, p0 = SIMD4<Float>.zero, p1 = SIMD4<Float>.zero, uv = SIMD4<Float>.zero
    var paint = 0, clip = 0, start = 0, count = 0, flag: CGFloat = 0, unit = 1.0, grow: CGFloat = 1, opacity = 1.0
    static let size = 11

    func write(to data: inout [SIMD4<Float>], target: CGSize) {
        func f(_ a: Double, _ b: Double, _ c: Double, _ d: Double) -> SIMD4<Float> {
            SIMD4(Float(a), Float(b), Float(c), Float(d))
        }
        let m = matrix
        data.append(f(m.a, m.b, m.c, m.d))
        data.append(f(m.x, m.y, m.gx, m.gy))
        data.append(SIMD4(rect))
        data.append(SIMD4(corners))
        data.append(SIMD4(color))
        data.append(p0)
        data.append(p1)
        data.append(uv)
        data.append(f(Double(kind), Double(paint), Double(clip), Double(start)))
        data.append(f(Double(count), Double(flag), unit, Double(grow)))
        data.append(f(Double(target.width), Double(target.height), opacity, isSmooth ? 1 : 0))
    }
}

extension SIMD4<Float> {
    init(_ r: CGRect) { self.init(Float(r.minX), Float(r.minY), Float(r.width), Float(r.height)) }
    init(_ c: Corners) { self.init(Float(c.topLeft), Float(c.topRight), Float(c.bottomRight), Float(c.bottomLeft)) }
    init(_ c: RGBA) { self.init(Float(c.r), Float(c.g), Float(c.b), Float(c.a)) }
    init(_ a: CGPoint, _ b: CGPoint) { self.init(Float(a.x), Float(a.y), Float(b.x), Float(b.y)) }
}
