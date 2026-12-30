/// Tells tests and the page what moves, what a finger would touch and which views drew something.
@MainActor private enum Inspection {
    private struct Actor {
        weak var layer: Layer?
        let title: String
    }
    private static var cast: [Actor] = [], names: [String: Int] = [:]

    static func restart() { (cast, names) = ([], [:]) }

    /// Everything that has moved since the film started, as it looks now.
    static func film() -> String {
        find(Components.Window.shared.layer)
        return cast.compactMap { actor in
            guard let layer = actor.layer, layer.isOnScreen else { return nil }
            let p = layer.presentation
            let r = layer.screenMatrix(CGRect(origin: .zero, size: p.frame.size))
            var color = ""
            if case .fill(_, .color(let c)) = p.contents {
                color =
                    "rgba(\(Int(c.r * 255 + 0.5)), \(Int(c.g * 255 + 0.5)), \(Int(c.b * 255 + 0.5)), \(round(c.a * 1000) / 1000))"
            }
            return [actor.title, "\(r.minX)", "\(r.minY)", "\(r.width)", "\(r.height)", "\(p.opacity)", color].joined(
                separator: "\u{1F}")
        }.joined(separator: "\u{1E}")
    }

    private static func find(_ layer: Layer) {
        if layer.reaction?.semantics?.isHidden == true { return }
        if layer.isMoving, !layer.movesForever, !cast.contains(where: { $0.layer === layer }) {
            let name = name(layer)
            let count = (names[name] ?? 0) + 1
            names[name] = count
            cast.append(Actor(layer: layer, title: count > 1 ? "\(name) #\(count)" : name))
        }
        for l in layer.shown { find(l) }
    }
    private static func text(_ layer: Layer) -> String? {
        if case .text(let t) = layer.properties.contents { return t.layout.runs.map(\.text).joined() }
        return layer.reaction?.semantics.flatMap { $0.label ?? ($0.role == .text ? $0.value : nil) }
    }
    private static func name(_ layer: Layer) -> String {
        func inside(_ l: Layer) -> [String] { text(l).map { [$0] } ?? l.sublayers.flatMap(inside) }
        let own = inside(layer).joined(separator: ", ")
        if !own.isEmpty { return own }
        var at = layer.superlayer
        while let l = at {
            if let label = l.reaction?.semantics?.label { return label }
            at = l.superlayer
        }
        return "shape"
    }
}

extension StateNode {
    /// The nodes from this one down to the one with a number.
    fileprivate func path(to number: Int) -> [StateNode]? {
        if id == number { return [self] }
        for kid in kids.values { if let rest = kid.path(to: number) { return [self] + rest } }
        return nil
    }
}

extension Layer {
    fileprivate var isOnScreen: Bool {
        var at = self
        while let up = at.superlayer { at = up }
        return at === Components.Window.shared.layer
    }
}

/// The app's own views around a layer, from the outside in.
@MainActor private func views(around layer: Layer) -> [String] {
    for around in sequence(first: layer, next: \.superlayer) {
        // An element makes the numbers of its layers from that of its node.
        guard let id = Session.shared.layers.id(of: around), let path = Session.shared.root.path(to: id / 1024)
        else { continue }
        return path.compactMap(\.typeName).filter { !$0.hasPrefix("SwiftUI.") }.map {
            String($0.split(separator: ".").last ?? "")
        }
    }
    return []
}

/// Where a layer is on the screen, and the views it is in.
@MainActor private func origin(of layer: Layer?) -> String {
    guard let layer else { return "" }
    let area = layer.screenMatrix(CGRect(origin: .zero, size: layer.presentation.frame.size))
    let frame = [area.minX, area.minY, area.width, area.height].map { "\($0)" }
    return (frame + views(around: layer)).joined(separator: "\u{1F}")
}

/// 0 starts a film, 1 describes a frame of it, 2 says which elements a finger at a point reaches. 3 says which of the
/// app's views the element with the number `x` is in, and 4 the same about what is drawn at a point.
@_cdecl("ui_inspect") @MainActor public func ui_inspect(_ what: Int32, _ x: Double, _ y: Double) {
    let point = CGPoint(x: x, y: y)
    switch what {
    case 0: Inspection.restart()
    case 1: Host.call("inspected", Inspection.film())
    case 2: Host.call("inspected", SemanticTree.shared.elements(at: point).map(String.init).joined(separator: " "))
    case 3: Host.call("inspected", origin(of: SemanticTree.shared.layer(Int(x))))
    default: Host.call("inspected", origin(of: Components.Window.shared.layer.hit(point)?.last))
    }
}
