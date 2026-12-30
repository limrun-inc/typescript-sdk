import Foundation
import Graphics
import Layers

/// Like UIStepper.
@MainActor package final class Stepper: Component {
    package static let size = CGSize(width: 95, height: 32)
    package var increase: (() -> Void)?, decrease: (() -> Void)?
    private let line = Layer()
    @MainActor private final class Half {
        let layer = Layer(), glyph = Layer(), responder = Responder()
        init(_ label: String) {
            responder.attach(to: layer)
            responder.semantics = Semantics(.button, label: label)
            layer.add(glyph)
        }
    }
    private let minus = Half("Decrement"), plus = Half("Increment")

    override package init() {
        super.init()
        layer.setSublayers([minus.layer, plus.layer, line])
    }
    override package func sizeThatFits(width: CGFloat?, height: CGFloat?) -> CGSize { Self.size }
    override package func layout(_ timing: Timing?) {
        layer.update(timing) { $0.contents = .fill(.capsule, .color(appearance.pick(.weakFill))) }
        layer.touchability = appearance.isEnabled ? .normal : .off
        line.update {
            $0.frame = CGRect(x: 47, y: 7, width: 1, height: 18)
            $0.contents = .fill(.rectangle, .color(appearance.pick(.separator)))
        }
        for (half, x, action) in [(minus, CGFloat(0), decrease), (plus, 48, increase)] {
            half.layer.update { $0.frame = CGRect(x: x, y: 0, width: 47, height: 32) }
            half.layer.touchability = action == nil ? .off : .solid
            half.responder.semantics?.isEnabled = action != nil
            half.responder.setRecognizers([.tap { action?() }])
            half.responder.pressed = { [weak half] on in
                half?.glyph.update(.easeOut(on ? 0.01 : 0.25)) { $0.opacity = on ? 0.4 : 1 }
            }
            half.glyph.update {
                $0.frame = CGRect(x: 16, y: 8.5, width: 15, height: 15)
                var steps: [Outline.Step] = [.move(CGPoint(x: 0.5, y: 7.5)), .line(CGPoint(x: 14.5, y: 7.5))]
                if half === plus { steps += [.move(CGPoint(x: 7.5, y: 0.5)), .line(CGPoint(x: 7.5, y: 14.5))] }
                var pen = Stroke(width: 1.8)
                pen.cap = .round
                let color = appearance.pick(.label).faded(action == nil || !appearance.isEnabled ? 0.3 : 1)
                $0.contents = .stroke(.outline(Outline(steps), evenOdd: false), .color(color), pen)
            }
        }
    }
}
