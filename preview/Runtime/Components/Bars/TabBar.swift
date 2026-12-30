import Foundation
import Graphics
import Layers

/// Like UITabBar: a floating piece of glass. The app puts a label into each tab.
/// Specs/Navigation/TabBar.md has the measurements.
@MainActor package final class TabBar: Component {
    /// Where the bar stands, which decides how its tabs look.
    package enum Place {
        /// Above the bottom edge, with icons over the titles.
        case bottom
        /// Above the bottom edge of a phone on its side, with icons beside the titles.
        case low
        /// At the top of a tablet, with titles only.
        case top
    }
    package var place = Place.bottom
    private var barHeight: CGFloat { place == .bottom ? 62 : 44 }
    /// How wide each label is on its own.
    package var labels: [CGFloat] = []
    package var selected = 0, chosen: (Int) -> Void = { _ in }
    private static let widest: CGFloat = 352, edge: CGFloat = 4
    private let pill = Layer(), lens = Layer(), items = Layer()
    private var tabs: [Layer] = [], held: CGFloat?

    override package init() {
        super.init()
        layer.setSublayers([pill, items, lens])
        lens.touchability = .off
        responder.setRecognizers([
            Recognizer(
                .tap(count: 1),
                ended: { [weak self] d in
                    guard let self else { return }
                    chosen(index(d.location.x))
                }),
            Recognizer(
                .drag(distance: 4, .horizontal),
                changed: { [weak self] d in
                    self?.held = d.location.x
                    self?.layout(.spring(0.2))
                },
                ended: { [weak self] d in
                    guard let self else { return }
                    let i = index(d.location.x)
                    if i != selected { chosen(i) }
                },
                reset: { [weak self] in
                    self?.held = nil
                    self?.layout(.spring(0.35, bounce: 0.15))
                }),
        ])
    }

    private var widths: [CGFloat] {
        if place == .top { return labels.map { $0 + 32 } }
        if place == .low { return labels.map { $0 + 47 } }
        if labels.count > 4 { return labels.map { max(74, $0 + 30.7) } }
        return labels.map { _ in max(94, (labels.max() ?? 0) + 38.7) }
    }
    /// Neighbours overlap, and overlap more when there is not enough room.
    private var overlap: CGFloat {
        guard labels.count > 1, place != .top else { return 0 }
        if place == .low { return -4 }
        return max(8, (widths.reduce(0, +) - Self.widest) / CGFloat(labels.count - 1))
    }
    private func index(_ x: CGFloat) -> Int {
        let all = labels.indices.map(frame)
        return all.indices.min { abs(all[$0].midX - x) < abs(all[$1].midX - x) } ?? 0
    }
    package func frame(_ index: Int) -> CGRect {
        let x = widths.prefix(index).reduce(Self.edge) { $0 + $1 - overlap }
        return CGRect(x: x, y: Self.edge, width: widths[index], height: barHeight - 2 * Self.edge)
    }
    override package func host(_ index: Int) -> Layer {
        while tabs.count <= index {
            let l = Layer()
            let r = Responder()
            r.attach(to: l)
            r.semantics = Semantics(.tab)
            r.activated = { [weak self, i = tabs.count] in self?.chosen(i) }
            l.touchability = .off
            tabs.append(l)
        }
        return tabs[index]
    }
    override package func sizeThatFits(width: CGFloat?, height: CGFloat?) -> CGSize {
        CGSize(width: labels.isEmpty ? 0 : frame(labels.count - 1).maxX + Self.edge, height: barHeight)
    }
    override package func layout(_ timing: Timing?) {
        layer.touchability = .solid
        layer.update(timing) {
            $0.contents = .material(.capsule, .glass(SystemGlass.regular(appearance)))
            $0.shadow = SystemGlass.shadow
        }
        items.update { $0.frame = CGRect(origin: .zero, size: size) }
        items.setSublayers(labels.indices.map(host))
        for i in labels.indices {
            host(i).update { $0.frame = frame(i) }
            host(i).reaction?.semantics?.isSelected = i == selected
        }
        guard labels.indices.contains(selected) else { return }
        var at = frame(held.map(index) ?? selected)
        if let held { at.origin.x = min(max(Self.edge, held - at.width / 2), size.width - at.width - Self.edge) }
        pill.update(timing) {
            $0.frame = at
            $0.contents = .fill(.capsule, .color(appearance.pick(.weakFill)))
            $0.opacity = held == nil ? 1 : 0
        }
        var glass = SystemGlass.clear(appearance)
        glass.blur = 0.3
        lens.update(timing) {
            $0.frame = at
            $0.contents = .material(.capsule, .glass(glass))
            $0.transform.scale = held == nil ? CGSize(width: 1, height: 1) : CGSize(width: 1.15, height: 1.25)
            $0.opacity = held == nil ? 0 : 1
        }
    }
}
