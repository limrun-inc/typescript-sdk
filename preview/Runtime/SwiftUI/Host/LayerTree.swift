/// The layers on the screen, by the ids of the views that made them.
@MainActor final class LayerTree {
    private struct Live { var spec: LayerSpec, layer: Layer }
    private var live: [Int: Live] = [:]
    private var next: [Int: Live] = [:]
    private var root: Layer?
    /// How new layers start that take the place of others.
    private var starts: [Int: LayerSpec] = [:]

    func layer(_ id: Int) -> Layer? { live[id]?.layer }
    func id(of layer: Layer) -> Int? { live.first { $0.value.layer === layer }?.key }

    /// Shows a new render. `transaction` moves what was removed and does not say how itself.
    func commit(_ spec: LayerSpec, _ transaction: Timing?) {
        var ids: [Int: LayerSpec] = [:]
        index(spec, &ids)
        var gone: [(index: Int, old: Live, parent: Layer, timing: Timing?)] = []
        for (id, old) in live where ids[id] == nil {
            // Whatever is in a removed layer leaves with it.
            guard let around = old.spec.parent, let kept = ids[around.id], let parent = old.layer.superlayer,
                let index = parent.sublayers.firstIndex(where: { $0 === old.layer })
            else { continue }
            gone.append((index, old, parent, kept.timing ?? transaction))
        }
        // On their way out, layers stay in front of each other as they were.
        for (_, old, parent, timing) in gone.sorted(by: { $0.index < $1.index }) {
            if let timing { leave(old.spec, timing, from: origin(old.spec), to: ids[old.spec.parent!.id].map(place)!) }
            var last = old.layer.properties
            old.spec.exit(&last)
            parent.remove(old.layer, leavingAs: last, timing.map { old.spec.exitTiming ?? $0 })
        }
        next = [:]
        next.reserveCapacity(ids.count)
        let layer = show(spec, isTop: false)
        live = next
        next = [:]
        starts = [:]
        if root !== layer {
            root = layer
            Components.Window.shared.layer.setSublayers([layer])
        }
    }

    /// Moves a removed layer, or ones in it, to the views that take their place.
    private func leave(_ s: LayerSpec, _ timing: Timing, from old: CGPoint, to new: CGPoint) {
        if let end = s.leaves?() {
            end.look.frame = end.look.frame.offsetBy(dx: old.x - new.x, dy: old.y - new.y)
            var ends: [Int: LayerSpec] = [:]
            index(end, &ends)
            for (id, end) in ends { live[id]?.layer.update(timing, end.lend) }
        } else {
            for k in s.kids { leave(k, timing, from: .zero, to: .zero) }
        }
    }
    /// Where a layer's parent is.
    private func origin(_ s: LayerSpec) -> CGPoint { s.parent.map(place) ?? .zero }
    private func place(_ s: LayerSpec) -> CGPoint {
        sequence(first: s, next: \.parent).reduce(.zero) {
            CGPoint(x: $0.x + $1.look.frame.minX, y: $0.y + $1.look.frame.minY)
        }
    }

    private func index(_ s: LayerSpec, _ ids: inout [Int: LayerSpec]) {
        ids[s.id] = s
        if let mask = s.mask { index(mask, &ids) }
        for k in s.kids { index(k, &ids) }
    }

    /// `isTop` says that the layer around this one was there before.
    private func show(_ s: LayerSpec, isTop: Bool) -> Layer {
        var old = live[s.id]
        if let c = s.component, old?.layer !== c.layer { old = nil }
        if s.component == nil, old?.spec.component != nil { old = nil }
        let layer = old?.layer ?? s.component?.layer ?? Layer()
        next[s.id] = Live(spec: s, layer: layer)
        let timing = old == nil ? nil : s.timing

        if let c = s.component {
            layer.update(timing) {
                $0.frame = s.look.frame
                $0.opacity = s.look.opacity
                $0.transform = s.look.transform
                $0.isHidden = s.look.isHidden
            }
            c.layout(timing)
        } else {
            layer.touchability = s.touchability
            react(s, layer)
            if let r = layer.reaction { r.setProperties(s.look, timing) } else { layer.set(s.look, timing) }
        }
        if old == nil, s.timing != nil, let start = s.arrives?() { index(start, &starts) }
        let start = old == nil ? starts[s.id] : nil
        if old == nil, isTop || start != nil, let timing = s.timing {
            let rest = layer.properties
            var first = rest
            start?.lend(&first)
            if isTop { s.enter(&first) }
            layer.set(first)
            layer.set(rest, timing)
        }
        layer.mask = s.mask.map { show($0, isTop: false) }

        var places = Set(old?.spec.kids.map(\.place) ?? [])
        var kids: [Int: [Layer]] = [:]
        for k in s.kids {
            places.insert(k.place)
            kids[k.place, default: []].append(show(k, isTop: old != nil))
        }
        for place in places { (s.component?.host(place) ?? layer).setSublayers(kids[place] ?? []) }
        return layer
    }

    private func react(_ s: LayerSpec, _ layer: Layer) {
        guard s.semantics != nil || s.pressedLook != nil || s.react != nil || !s.recognizers.isEmpty else {
            if let r = layer.reaction {
                r.setRecognizers([])
                layer.responder = nil
            }
            return
        }
        let r = layer.reaction ?? Responder()
        if r.layer == nil { r.attach(to: layer) }
        r.setRecognizers(s.recognizers)
        r.reach = s.reach
        r.rank = s.rank
        r.semantics = s.semantics
        r.pressedLook = s.pressedLook
        (r.hovered, r.menuRequested, r.pressed, r.touched, r.activated) = (nil, nil, nil, nil, nil)
        r.drop = nil
        s.react?(r)
    }
}
