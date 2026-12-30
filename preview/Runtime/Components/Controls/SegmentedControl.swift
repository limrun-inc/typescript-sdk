import Foundation
import Graphics
import Layers

/// Like UISegmentedControl. The app puts a label into each segment.
@MainActor package final class SegmentedControl: Component {
    /// Of the widest label, for when nothing else decides the width.
    package var labelWidth: CGFloat = 0
    package var count = 0, selected: Int?, changed: (Int) -> Void = { _ in }
    /// What it draws reaches a point below the space it asks for.
    package static let height: CGFloat = 32, space: CGFloat = 31
    private let track = Layer(), knob = LiquidKnob(), labels = Layer()
    private var segments: [Layer] = [], isPressed = false, dragged: Int?
    /// Where the knob was put last. It moves on its own, even if the app does not animate the change.
    private var shown: Int?

    override package init() {
        super.init()
        layer.setSublayers([track, knob.layer, labels])
        for part in [track, knob.layer] { part.touchability = .off }
        responder.pressed = { [weak self] on in
            guard let self, !on, dragged == nil else { return }
            isPressed = false
            layout(.spring(0.3))
        }
        responder.setRecognizers([
            Recognizer(
                .tap(count: 1),
                ended: { [weak self] d in
                    guard let self else { return }
                    choose(index(d.location.x))
                }),
            Recognizer(
                .drag(distance: 6, .horizontal),
                changed: { [weak self] d in
                    guard let self else { return }
                    // Only the selected segment can be picked up.
                    if dragged == nil, index(d.start.x) != selected { return }
                    dragged = index(d.location.x)
                    isPressed = true
                    layout(.spring(0.3))
                },
                ended: { [weak self] _ in if let i = self?.dragged { self?.choose(i) } },
                reset: { [weak self] in
                    self?.dragged = nil
                    self?.isPressed = false
                    self?.layout(.spring(0.3))
                }),
        ])
    }
    private func choose(_ i: Int) { if i != selected { changed(i) } }
    private func index(_ x: CGFloat) -> Int {
        min(max(0, count - 1), max(0, Int(x / max(1, size.width / CGFloat(max(1, count))))))
    }
    package func segment(_ i: Int, of size: CGSize) -> CGRect {
        let w = size.width / CGFloat(max(1, count))
        return CGRect(x: CGFloat(i) * w, y: 0, width: w, height: Self.height)
    }
    override package func host(_ index: Int) -> Layer {
        while segments.count <= index {
            let l = Layer()
            let r = Responder()
            r.attach(to: l)
            r.semantics = Semantics(.button)
            r.activated = { [weak self, i = segments.count] in self?.choose(i) }
            l.touchability = .off
            segments.append(l)
        }
        return segments[index]
    }
    /// What screen readers call a segment whose label is not inside its layer.
    package func name(_ index: Int, _ name: String?) { host(index).reaction?.semantics?.label = name }
    override package func sizeThatFits(width: CGFloat?, height: CGFloat?) -> CGSize {
        CGSize(width: width ?? (labelWidth + 12) * CGFloat(count) + 4, height: Self.space)
    }
    override package func layout(_ timing: Timing?) {
        layer.touchability = appearance.isEnabled ? .solid : .off
        track.update {
            $0.frame = CGRect(x: 0, y: 0, width: size.width, height: Self.height)
            $0.contents = .fill(.capsule, .color(appearance.pick(.weakFill)))
        }
        labels.update { $0.frame = CGRect(origin: .zero, size: size) }
        labels.setSublayers((0..<count).map(host))
        for i in 0..<count {
            host(i).update { $0.frame = segment(i, of: size) }
            host(i).reaction?.semantics?.isSelected = i == selected
        }
        let old = shown
        shown = dragged ?? selected
        guard let at = shown else { return knob.layer.update { $0.isHidden = true } }
        let timing = timing ?? (old != nil && old != at ? .spring(0.3) : nil)
        knob.layer.update { $0.isHidden = false }
        knob.place(
            segment(at, of: size).insetBy(dx: 2, dy: 2), color: appearance.isDark ? RGBA(hex: 0x636366) : .white,
            isLifted: isPressed,
            growth: 1.15, appearance, timing)
    }
}
