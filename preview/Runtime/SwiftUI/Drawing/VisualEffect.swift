import Layers

/// Changes how a view looks once it is known where the view is. The place itself stays.
public protocol VisualEffect { var _changes: _VisualChanges { get } }
public struct _VisualChanges {
    var looks: [@MainActor (EffectElement, inout LayerProperties) -> Void] = []
    @MainActor func look(_ element: EffectElement) -> LayerProperties {
        var whole = LayerProperties()
        for change in looks {
            var one = LayerProperties()
            change(element, &one)
            whole.add(one)
        }
        return whole
    }
}
public struct EmptyVisualEffect: VisualEffect {
    public init() {}
    public var _changes: _VisualChanges { .init() }
}
private struct ChangedVisualEffect: VisualEffect { let _changes: _VisualChanges }

extension VisualEffect {
    private func then(_ look: @escaping @MainActor (EffectElement, inout LayerProperties) -> Void) -> some VisualEffect
    {
        ChangedVisualEffect(_changes: .init(looks: _changes.looks + [look]))
    }
    public func offset(x: CGFloat = 0, y: CGFloat = 0) -> some VisualEffect {
        then { $1.transform.move = CGSize(width: x, height: y) }
    }
    public func offset(_ offset: CGSize) -> some VisualEffect { self.offset(x: offset.width, y: offset.height) }
    public func scaleEffect(_ s: CGFloat, anchor: UnitPoint = .center) -> some VisualEffect {
        scaleEffect(x: s, y: s, anchor: anchor)
    }
    public func scaleEffect(_ s: CGSize, anchor: UnitPoint = .center) -> some VisualEffect {
        scaleEffect(x: s.width, y: s.height, anchor: anchor)
    }
    public func scaleEffect(x: CGFloat = 1, y: CGFloat = 1, anchor: UnitPoint = .center) -> some VisualEffect {
        then {
            $1.transform.anchor = anchor.point
            $1.transform.scale = CGSize(width: x, height: y)
        }
    }
    public func rotationEffect(_ a: Angle, anchor: UnitPoint = .center) -> some VisualEffect {
        then {
            $1.transform.anchor = anchor.point
            $1.transform.angle = a.radians
        }
    }
    public func rotation3DEffect(
        _ a: Angle, axis: (x: CGFloat, y: CGFloat, z: CGFloat), anchor: UnitPoint = .center, anchorZ: CGFloat = 0,
        perspective: CGFloat = 1
    ) -> some VisualEffect {
        then {
            $1.transform.anchor = anchor.point
            $1.transform.angle = a.radians
            $1.transform.axis = (Double(axis.x), Double(axis.y), Double(axis.z))
            $1.transform.perspective = max(0.05, Double(perspective))
        }
    }
    public func opacity(_ v: Double) -> some VisualEffect { then { $1.opacity = min(1, max(0, v)) } }
    public func blur(radius: CGFloat, opaque: Bool = false) -> some VisualEffect {
        then { $1.filters = [.blur(radius)] }
    }
    public func brightness(_ v: Double) -> some VisualEffect { then { $1.filters = [.brightness(v)] } }
    public func contrast(_ v: Double) -> some VisualEffect { then { $1.filters = [.contrast(v)] } }
    public func saturation(_ v: Double) -> some VisualEffect { then { $1.filters = [.saturation(v)] } }
    public func grayscale(_ v: Double) -> some VisualEffect { then { $1.filters = [.grayscale(v)] } }
    public func hueRotation(_ a: Angle) -> some VisualEffect { then { $1.filters = [.hueRotation(a.radians)] } }
    public func colorEffect(_ shader: Shader, isEnabled: Bool = true) -> some VisualEffect {
        then { if isEnabled { shader.apply(.color, .zero, $0, &$1) } }
    }
    public func distortionEffect(_ shader: Shader, maxSampleOffset: CGSize, isEnabled: Bool = true) -> some VisualEffect
    {
        then { if isEnabled { shader.apply(.distortion, maxSampleOffset, $0, &$1) } }
    }
    public func layerEffect(_ shader: Shader, maxSampleOffset: CGSize, isEnabled: Bool = true) -> some VisualEffect {
        then { if isEnabled { shader.apply(.layer, maxSampleOffset, $0, &$1) } }
    }
}

extension View {
    /// Changes how the view looks once its place is known.
    func placed(_ look: @MainActor @escaping (EffectElement, GeometryProxy) -> LayerProperties) -> some View {
        wrap { c, e in
            let now = Ref(LayerProperties())
            let x = EffectElement(c, e) { $1.add(now.v) }
            x.onLayout = { now.v = look($0, GeometryProxy(rect: $0.frame, insets: .init())) }
            return x
        }
    }
    public func visualEffect(_ f: @escaping (EmptyVisualEffect, GeometryProxy) -> some VisualEffect) -> some View {
        placed { f(EmptyVisualEffect(), $1)._changes.look($0) }
    }
}
extension LayerProperties {
    func blended(to end: LayerProperties, _ t: Double) -> LayerProperties {
        var now = end
        now.opacity = opacity.blended(to: end.opacity, t)
        now.transform = transform.blended(to: end.transform, t)
        now.filters = filters.blended(to: end.filters, t)
        return now
    }
    /// Takes over what another look changes.
    mutating func add(_ o: LayerProperties) {
        opacity *= o.opacity
        filters += o.filters
        transform.move.width += o.transform.move.width
        transform.move.height += o.transform.move.height
        if o.transform.scale != CGSize(width: 1, height: 1) || o.transform.angle != 0 {
            transform.anchor = o.transform.anchor
        }
        transform.scale.width *= o.transform.scale.width
        transform.scale.height *= o.transform.scale.height
        if o.transform.angle != 0 {
            transform.angle += o.transform.angle
            transform.axis = o.transform.axis
            transform.perspective = o.transform.perspective
        }
    }
}
