import Foundation
import Layers

/// A matrix for points of a plane, which are rows: `[x y 1] * matrix`.
public struct ProjectionTransform: Equatable, Sendable {
    public var m11: CGFloat = 1, m12: CGFloat = 0, m13: CGFloat = 0
    public var m21: CGFloat = 0, m22: CGFloat = 1, m23: CGFloat = 0
    public var m31: CGFloat = 0, m32: CGFloat = 0, m33: CGFloat = 1
    public init() {}
    public init(_ m: CGAffineTransform) { (m11, m12, m21, m22, m31, m32) = (m.a, m.b, m.c, m.d, m.tx, m.ty) }
    public init(_ m: CATransform3D) {
        (m11, m12, m13) = (m.m11, m.m12, m.m14)
        (m21, m22, m23) = (m.m21, m.m22, m.m24)
        (m31, m32, m33) = (m.m41, m.m42, m.m44)
    }
    public var isIdentity: Bool { self == ProjectionTransform() }
    public var isAffine: Bool { m13 == 0 && m23 == 0 && m33 == 1 }
    public func concatenating(_ o: ProjectionTransform) -> ProjectionTransform {
        var r = ProjectionTransform()
        func times(_ a: CGFloat, _ b: CGFloat, _ c: CGFloat) -> (CGFloat, CGFloat, CGFloat) {
            (a * o.m11 + b * o.m21 + c * o.m31, a * o.m12 + b * o.m22 + c * o.m32, a * o.m13 + b * o.m23 + c * o.m33)
        }
        (r.m11, r.m12, r.m13) = times(m11, m12, m13)
        (r.m21, r.m22, r.m23) = times(m21, m22, m23)
        (r.m31, r.m32, r.m33) = times(m31, m32, m33)
        return r
    }
    @discardableResult public mutating func invert() -> Bool {
        guard let i = matrix.inverse else { return false }
        self = ProjectionTransform()
        (m11, m12, m13) = (CGFloat(i.a), CGFloat(i.b), CGFloat(i.gx))
        (m21, m22, m23) = (CGFloat(i.c), CGFloat(i.d), CGFloat(i.gy))
        (m31, m32) = (CGFloat(i.x), CGFloat(i.y))
        return true
    }
    public func inverted() -> ProjectionTransform {
        var r = self
        r.invert()
        return r
    }
    var matrix: Matrix {
        let w = m33 == 0 ? 1 : Double(m33)
        return Matrix(
            a: Double(m11) / w, b: Double(m12) / w, c: Double(m21) / w, d: Double(m22) / w, x: Double(m31) / w,
            y: Double(m32) / w, gx: Double(m13) / w, gy: Double(m23) / w)
    }
}

/// Moves how a view is drawn, and leaves its place in the layout alone.
public protocol GeometryEffect: Animatable, ViewModifier where Body == Never {
    func effectValue(size: CGSize) -> ProjectionTransform
}

extension GeometryEffect {
    public func body(content: Content) -> Never { fatalError("\(Self.self) has no body") }
    /// Layout never knows about effects here, so there is nothing more to ignore.
    public func ignoredByLayout() -> Self { self }
    @MainActor public func _build<V: View>(_ content: V, _ ctx: _BuildContext) -> [LayoutElement] {
        let shown = ctx.animated(self)
        return ctx.build(content.fx { $1.transform.matrix = shown.effectValue(size: $0.frame.size).matrix })
    }
}
