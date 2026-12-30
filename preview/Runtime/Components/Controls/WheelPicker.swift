import Foundation
import Graphics
import Layers

/// Like UIPickerView with one column: rows on a cylinder. The app puts a label into each row.
@MainActor package final class WheelPicker: Component {
    package static let rowHeight: CGFloat = 32, height: CGFloat = 216
    private static let radius: CGFloat = 112
    package var count = 0, selected = 0, changed: (Int) -> Void = { _ in }
    private let band = Layer(), wheel = Layer()
    private var rows: [Layer] = [], offset: Double = 0, motion: ScrollMotion?, start: Double?

    override package init() {
        super.init()
        layer.setSublayers([band, wheel])
        responder.touched = { [weak self] in
            defer { self?.motion = nil }
            return self?.motion != nil
        }
        responder.setRecognizers([
            Recognizer(
                .tap(count: 1),
                ended: { [weak self] d in
                    guard let self else { return }
                    let turn = asin(min(1, max(-1, (d.location.y - size.height / 2) / Self.radius)))
                    go(to: offset + Double(turn * Self.radius), speed: 0)
                }),
            Recognizer(
                .drag(distance: 4, .vertical),
                changed: { [weak self] d in
                    guard let self else { return }
                    if start == nil { start = offset + Double(d.translation.height) }
                    let (x, last) = (start! - Double(d.translation.height), Double(max(0, count - 1)) * 32)
                    offset =
                        x < 0
                        ? ScrollMotion.stretched(x, over: 100)
                        : x > last ? last + ScrollMotion.stretched(x - last, over: 100) : x
                    turn()
                },
                ended: { [weak self] d in
                    guard let self else { return }
                    let free = ScrollMotion(at: offset, speed: Double(-d.velocity.height), within: -1e9...1e9, start: 0)
                    go(to: free.rest, speed: Double(-d.velocity.height))
                }, reset: { [weak self] in self?.start = nil }),
        ])
    }
    private func go(to place: Double, speed: Double) {
        let i = min(max(0, Int((place / 32).rounded())), max(0, count - 1))
        motion = ScrollMotion(from: offset, speed: speed, to: Double(i) * 32, stiffness: 9, start: LayerClock.now)
        layer.onFrame = { [weak self] now in
            guard let self, let motion else { return .still }
            offset = motion.offset(at: now)
            turn()
            if !LayerClock.isPast(motion.end) { return .moves }
            self.motion = nil
            if i != selected { changed(i) }
            return .still
        }
    }
    override package func host(_ index: Int) -> Layer {
        while rows.count <= index { rows.append(Layer()) }
        return rows[index]
    }
    override package func sizeThatFits(width: CGFloat?, height: CGFloat?) -> CGSize {
        CGSize(width: width ?? 320, height: min(Self.height, height ?? Self.height))
    }
    override package func layout(_ timing: Timing?) {
        layer.touchability = .solid
        layer.update { $0.clip = .rectangle }
        band.update {
            $0.frame = CGRect(x: 8, y: size.height / 2 - 16, width: size.width - 16, height: 32)
            $0.contents = .fill(.capsule, .color(appearance.pick(.weakFill)))
        }
        wheel.update { $0.frame = CGRect(origin: .zero, size: size) }
        wheel.setSublayers((0..<count).map(host))
        let place = Double(selected) * 32
        if motion == nil, start == nil, abs(place - offset) > 0.5 {
            if timing == nil { offset = place } else { go(to: place, speed: 0) }
        }
        turn()
    }
    private func turn() {
        for i in 0..<count {
            let angle = (Double(i) * 32 - offset) / Double(Self.radius)
            let isFront = abs(angle) < .pi / 2
            host(i).update {
                $0.isHidden = !isFront
                $0.frame = CGRect(
                    x: 0, y: size.height / 2 - 16 + CGFloat(sin(angle)) * Self.radius, width: size.width, height: 32)
                $0.transform.scale = CGSize(width: 0.9 + 0.1 * cos(angle), height: cos(angle))
                $0.opacity = abs(angle) < 0.15 ? 1 : max(0, 0.55 * cos(angle))
            }
        }
    }
}
