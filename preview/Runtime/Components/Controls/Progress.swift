import Foundation
import Graphics
import Layers

/// Like UIActivityIndicatorView: eight spokes that light up one after the other.
@MainActor package final class ActivityIndicator: Component {
    package var side: CGFloat = 20, color = RGBA(hex: 0x8E8E93)
    private var spokes: [Layer] = [], step = 0
    /// When it appeared, which is when it starts to turn.
    private var start: Double?

    override package init() {
        super.init()
        spokes = (0..<8).map { _ in Layer() }
        layer.setSublayers(spokes)
        responder.semantics = Semantics(.progress)
    }
    override package func sizeThatFits(width: CGFloat?, height: CGFloat?) -> CGSize {
        CGSize(width: side, height: side)
    }
    override package func layout(_ timing: Timing?) {
        // A bigger frame leaves the wheel as it is, in the middle.
        let unit = side / 24
        let corner = CGPoint(x: (size.width - side) / 2, y: (size.height - side) / 2)
        for (i, l) in spokes.enumerated() {
            l.update {
                $0.frame = CGRect(
                    x: corner.x + 10.75 * unit, y: corner.y + 0.75 * unit, width: 2.5 * unit, height: 7 * unit)
                $0.contents = .fill(.capsule, .color(color))
                $0.transform.anchor = CGPoint(x: 0.5, y: 11.25 / 7)
                $0.transform.angle = Double(i) * .pi / 4
            }
        }
        light()
        if layer.onFrame == nil {
            layer.onFrame = { [weak self] now in
                guard let self else { return .still }
                guard layer.superlayer != nil else {
                    start = nil
                    return .still
                }
                let begin = start ?? now
                start = begin
                let step = Int((now - begin) * 10 + 0.001) % 8
                if step != self.step {
                    self.step = step
                    light()
                }
                return .idle
            }
        }
    }
    private func light() {
        for (i, l) in spokes.enumerated() {
            let age = (step - i + 8) % 8
            l.update { $0.opacity = [1, 0.86, 0.72, 0.6, 0.5, 0.42, 0.35, 0.3][age] }
        }
    }
}

/// Like UIProgressView.
@MainActor package final class ProgressBar: Component {
    package var value = 0.0, thickness: CGFloat = 4
    private let filled = Layer()
    override package init() {
        super.init()
        layer.add(filled)
        responder.semantics = Semantics(.progress)
    }
    override package func sizeThatFits(width: CGFloat?, height: CGFloat?) -> CGSize {
        CGSize(width: width ?? 10, height: thickness)
    }
    override package func layout(_ timing: Timing?) {
        responder.semantics?.value = "\(value)"
        layer.update(timing) {
            $0.contents = .fill(.capsule, .color(appearance.pick(.fill)))
            $0.clip = .capsule
        }
        filled.update(timing) {
            $0.frame = CGRect(x: 0, y: 0, width: size.width * CGFloat(value.clamped(to: 0...1)), height: size.height)
            $0.contents = .fill(.capsule, .color(appearance.tint))
        }
    }
}

/// Like UIPageControl.
@MainActor package final class PageControl: Component {
    package var count = 0, current = 0, takesTouches = false
    override package func sizeThatFits(width: CGFloat?, height: CGFloat?) -> CGSize {
        CGSize(width: CGFloat(count) * 16, height: 8)
    }
    override package func layout(_ timing: Timing?) {
        layer.touchability = takesTouches ? .solid : .off
        let start = CGPoint(x: (size.width - CGFloat(count) * 16) / 2, y: (size.height - 8) / 2)
        while layer.sublayers.count < count { layer.add(Layer()) }
        layer.setSublayers(Array(layer.sublayers.prefix(count)))
        for (i, dot) in layer.sublayers.enumerated() {
            dot.update(i == current || dot.properties.frame.isEmpty ? timing : .easeOut(0.2)) {
                $0.frame = CGRect(x: start.x + CGFloat(i) * 16 + 4, y: start.y, width: 8, height: 8)
                $0.contents = .fill(.ellipse, .color(i == current ? .white : RGBA(0.63, 0.63, 0.65, 0.6)))
            }
        }
    }
}
