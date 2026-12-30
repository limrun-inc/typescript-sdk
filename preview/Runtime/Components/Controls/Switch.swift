import Foundation
import Graphics
import Layers

/// Like UISwitch.
@MainActor package final class Switch: Component {
    /// Specs/Controls/Switch.md has the measurements. The track is 2 points wider than the room it asks for.
    package static let size = CGSize(width: 61, height: 28)
    private static let track: CGFloat = 63, knob: CGFloat = 37
    package var isOn = false, onColor: RGBA?, changed: (Bool) -> Void = { _ in }
    private let track = Layer(), knob = LiquidKnob()
    private var isPressed = false, dragged: Bool?

    override package init() {
        super.init()
        layer.setSublayers([track, knob.layer])
        responder.pressed = { [weak self] on in
            self?.isPressed = on || self?.dragged != nil
            self?.layout(.spring(0.3))
        }
        responder.setRecognizers([
            .tap { [weak self] in
                guard let self else { return }
                changed(!isOn)
            },
            Recognizer(
                .drag(distance: 6, .horizontal),
                changed: { [weak self] d in
                    guard let self else { return }
                    isPressed = true
                    dragged = d.location.x > size.width / 2
                    layout(.spring(0.3))
                },
                ended: { [weak self] _ in
                    guard let self, let on = dragged else { return }
                    dragged = nil
                    if on != isOn { changed(on) }
                },
                reset: { [weak self] in
                    self?.dragged = nil
                    self?.isPressed = false
                    self?.layout(.spring(0.3))
                }),
        ])
    }
    /// What it showed last. It moves on its own, even if the app does not animate the change.
    private var shown: Bool?

    override package func sizeThatFits(width: CGFloat?, height: CGFloat?) -> CGSize { Self.size }
    override package func layout(_ timing: Timing?) {
        let on = dragged ?? isOn
        let timing = timing ?? (shown != nil && shown != on ? .spring(0.3) : nil)
        shown = on
        responder.semantics = Semantics(.toggle, label: label)
        responder.semantics?.value = isOn ? "true" : "false"
        responder.semantics?.isEnabled = appearance.isEnabled
        layer.touchability = appearance.isEnabled ? .solid : .off
        track.update(timing) {
            $0.frame = CGRect(x: 0, y: 0, width: Self.track, height: size.height)
            $0.contents = .fill(
                .capsule, .color(on ? onColor ?? appearance.pick(.green) : appearance.pick(.switchOff)))
            $0.opacity = appearance.isEnabled ? 1 : 0.5
        }
        knob.place(
            CGRect(x: on ? Self.track - Self.knob - 2 : 2, y: 2, width: Self.knob, height: size.height - 4),
            color: .white,
            isLifted: isPressed, appearance, timing)
    }
}
