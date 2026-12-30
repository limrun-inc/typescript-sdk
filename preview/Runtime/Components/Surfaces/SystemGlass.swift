import Foundation
import Graphics
import Layers

/// The system's surfaces. Specs/Materials/LiquidGlass.md has the measurements.
package enum SystemGlass {
    package static func regular(_ a: Appearance, tint: RGBA? = nil) -> Glass {
        var g = Glass(tint: a.isDark ? RGBA(0.13, 0.13, 0.14, 0.66) : RGBA(0.984, 0.984, 0.984, 0.72))
        g.blur = 2.6
        g.saturation = 2
        g.highlight = 0.22
        if let tint {
            g.tint = tint
            g.shade = 0.17
        }
        return g
    }
    package static func clear(_ a: Appearance, tint: RGBA? = nil) -> Glass {
        var g = Glass(tint: tint?.faded(0.4) ?? .clear)
        g.blur = 1.4
        g.saturation = 1.03
        g.rim = 19
        g.bend = 74
        g.lift = 0.088
        g.highlight = 0.37
        return g
    }
    /// The glass of things that cover others and hold text.
    package static func thick(_ a: Appearance) -> Glass {
        var g = regular(a)
        g.tint = a.isDark ? RGBA(0.17, 0.17, 0.19, 0.8) : RGBA(1, 1, 1, 0.7)
        g.blur = 10
        return g
    }
    package static let shadow = Shadow(color: RGBA(0, 0, 0, 0.146), blur: 18, offset: CGSize(width: 0, height: 7.5))
}

/// A piece of glass with something on it: toolbar buttons, menus, alerts and half open sheets.
@MainActor package final class GlassPanel: Component {
    package enum Style: Equatable, Sendable {
        case bar, thick, opaque(RGBA)
        case custom(Glass)
    }
    package var style = Style.bar, shape = Silhouette.capsule, isClipped = true
    private let inside = Layer()

    override package init() {
        super.init()
        layer.touchability = .solid
        layer.add(inside)
    }
    override package func host(_ index: Int) -> Layer { inside }
    override package func layout(_ timing: Timing?) {
        let glass: Contents =
            switch style {
            case .bar: .material(shape, .glass(SystemGlass.regular(appearance)))
            case .thick: .material(shape, .glass(SystemGlass.thick(appearance)))
            case .custom(let g): .material(shape, .glass(g))
            case .opaque(let c): .fill(shape, .color(c))
            }
        layer.update(timing) {
            $0.contents = glass
            $0.shadow = SystemGlass.shadow
        }
        inside.update(timing) {
            $0.frame = CGRect(origin: .zero, size: size)
            $0.clip = isClipped ? shape : nil
        }
    }
}

/// The part of a control that a finger moves. It is white at rest and turns into a drop of clear glass when touched.
@MainActor package final class LiquidKnob {
    package let layer = Layer()
    private let face = Layer(), lens = Layer()

    package init() { layer.setSublayers([face, lens]) }

    package func place(
        _ frame: CGRect, color: RGBA, isLifted: Bool, growth: CGFloat = 1.4, hasShadow: Bool = false,
        _ appearance: Appearance, _ timing: Timing?
    ) {
        layer.update(timing) {
            $0.frame = frame
            $0.transform.scale = isLifted ? CGSize(width: growth, height: growth) : CGSize(width: 1, height: 1)
        }
        let all = CGRect(origin: .zero, size: frame.size)
        face.update(timing) {
            $0.frame = all
            $0.contents = .fill(.capsule, .color(color))
            $0.shadow =
                hasShadow ? Shadow(color: RGBA(0, 0, 0, 0.12), blur: 3, offset: CGSize(width: 0, height: 1)) : nil
            $0.opacity = isLifted ? 0 : 1
        }
        var glass = SystemGlass.clear(appearance)
        glass.blur = 0.4
        lens.update(timing) {
            $0.frame = all
            $0.contents = .material(.capsule, .glass(glass))
            $0.shadow = Shadow(color: RGBA(0, 0, 0, 0.14), blur: 5, offset: CGSize(width: 0, height: 2))
            $0.opacity = isLifted ? 1 : 0
        }
    }
}
