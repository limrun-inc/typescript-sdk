extension View {
    func fx(_ f: @escaping EffectElement.Look) -> some View { wrap { EffectElement($0, $1, f) } }

    public func opacity(_ v: Double) -> some View { fx { $1.opacity = min(1, max(0, v)) } }

    public func shadow(color: Color = Color.black.opacity(0.33), radius: CGFloat, x: CGFloat = 0, y: CGFloat = 0)
        -> some View
    {
        wrap { c, e in
            let k = color.rgba(c.env)
            return EffectElement(c, e) {
                $1.shadow = Shadow(color: k, blur: radius, offset: CGSize(width: x, height: y))
            }
        }
    }

    public func blur(radius: CGFloat, opaque: Bool = false) -> some View { fx { $1.filters = [.blur(radius)] } }

    public func rotationEffect(_ a: Angle, anchor: UnitPoint = .center) -> some View {
        fx {
            $1.transform.anchor = anchor.point
            $1.transform.angle = a.radians
        }
    }

    public func scaleEffect(_ s: CGFloat, anchor: UnitPoint = .center) -> some View {
        scaleEffect(x: s, y: s, anchor: anchor)
    }

    public func scaleEffect(_ s: CGSize, anchor: UnitPoint = .center) -> some View {
        scaleEffect(x: s.width, y: s.height, anchor: anchor)
    }

    public func scaleEffect(x: CGFloat = 1, y: CGFloat = 1, anchor: UnitPoint = .center) -> some View {
        fx {
            $1.transform.anchor = anchor.point
            $1.transform.scale = CGSize(width: x, height: y)
        }
    }

    /// Mirrors a shape in languages that are read from the right.
    public func flipsForRightToLeftLayoutDirection(_ isOn: Bool) -> some View {
        Built { c in c.build(scaleEffect(x: isOn && c.env.layoutDirection == .rightToLeft ? -1 : 1)) }
    }

    public func rotation3DEffect(
        _ a: Angle, axis: (x: CGFloat, y: CGFloat, z: CGFloat), anchor: UnitPoint = .center, anchorZ: CGFloat = 0,
        perspective: CGFloat = 1
    ) -> some View {
        fx {
            $1.transform.anchor = anchor.point
            $1.transform.angle = a.radians
            $1.transform.axis = (Double(axis.x), Double(axis.y), Double(axis.z))
            $1.transform.perspective = max(0.05, Double(perspective))
        }
    }

    public func brightness(_ v: Double) -> some View { fx { $1.filters = [.brightness(v)] } }

    public func contrast(_ v: Double) -> some View { fx { $1.filters = [.contrast(v)] } }

    public func saturation(_ v: Double) -> some View { fx { $1.filters = [.saturation(v)] } }

    public func grayscale(_ v: Double) -> some View { fx { $1.filters = [.grayscale(v)] } }

    public func hueRotation(_ a: Angle) -> some View { fx { $1.filters = [.hueRotation(a.radians)] } }

    public func colorInvert() -> some View { fx { $1.filters = [.invert(1)] } }

    public func colorMultiply(_ c: Color) -> some View {
        wrap { x, e in
            let k = c.rgba(x.env)
            return EffectElement(x, e) {
                $1.filters = [.multiply(k)]
                $1.opacity = Double(k.a)
            }
        }
    }

    public func blendMode(_ m: BlendMode) -> some View { fx { $1.blend = m.blend } }

    public func compositingGroup() -> some View { fx { $1.isGroup = true } }

    public func hidden() -> some View { fx { $1.isHidden = true } }

    public func redacted(reason: RedactionReasons) -> some View { env { $0.f.redacted.insert(reason) } }

    public func unredacted() -> some View { env { $0.f.redacted = [] } }
}

/// What `scaleEffect` is made of. Some packages use it directly.
public struct _ScaleEffect: ViewModifier, Animatable {
    public var scale: CGSize, anchor: UnitPoint
    public init(scale: CGSize, anchor: UnitPoint = .center) { (self.scale, self.anchor) = (scale, anchor) }
    public var animatableData: AnimatablePair<CGFloat, CGFloat> {
        get { AnimatablePair(scale.width, scale.height) }
        set { scale = CGSize(width: newValue.first, height: newValue.second) }
    }
    public func body(content: Content) -> some View { content.scaleEffect(scale, anchor: anchor) }
}
