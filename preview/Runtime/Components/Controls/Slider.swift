import Foundation
import Graphics
import Layers

/// Like UISlider. Values are shares of the way from the lowest to the highest.
@MainActor package final class Slider: Component {
    package var value = 0.0, changed: (Double) -> Void = { _ in }, edited: (Bool) -> Void = { _ in }
    private let track = Layer(), filled = Layer(), knob = LiquidKnob()
    private static let knob = CGSize(width: 37, height: 24), height: CGFloat = 31
    private var isDragging = false

    override package init() {
        super.init()
        layer.setSublayers([track, filled, knob.layer])
        responder.setRecognizers([
            Recognizer(
                .drag(distance: 0, .horizontal),
                changed: { [weak self] d in
                    guard let self else { return }
                    if !isDragging {
                        isDragging = true
                        edited(true)
                    }
                    let room = max(1, size.width - Self.knob.width)
                    changed(Double((d.location.x - Self.knob.width / 2) / room).clamped(to: 0...1))
                    layout(.spring(0.25))
                },
                reset: { [weak self] in
                    guard let self, isDragging else { return }
                    isDragging = false
                    edited(false)
                    layout(.spring(0.3))
                })
        ])
    }
    override package func sizeThatFits(width: CGFloat?, height: CGFloat?) -> CGSize {
        CGSize(width: width ?? 10, height: Self.height)
    }
    override package func layout(_ timing: Timing?) {
        let share = CGFloat(value.clamped(to: 0...1))
        responder.semantics = Semantics(.slider, label: label)
        responder.semantics?.value = "\(share)"
        responder.semantics?.isEnabled = appearance.isEnabled
        layer.touchability = appearance.isEnabled ? .solid : .off
        let (w, k) = (size.width, Self.knob)
        let line = CGRect(x: 0, y: (size.height - 6) / 2, width: w, height: 6)
        track.update {
            $0.frame = line
            $0.contents = .fill(.capsule, .color(appearance.pick(.fill)))
        }
        let x = max(0, w - k.width) * share
        // The knob keeps up with the finger. Only its growing takes time.
        filled.update(isDragging ? nil : timing) {
            $0.frame = CGRect(x: 0, y: line.minY, width: k.width / 2 + x, height: 6)
            $0.contents = .fill(.capsule, .color(appearance.tint))
        }
        let frame = CGRect(x: x, y: (size.height - k.height) / 2, width: k.width, height: k.height)
        if isDragging { knob.layer.update { $0.frame = frame } }
        knob.place(frame, color: .white, isLifted: isDragging, hasShadow: true, appearance, timing)
    }
}

extension Double {
    func clamped(to r: ClosedRange<Double>) -> Double { min(max(self, r.lowerBound), r.upperBound) }
}
