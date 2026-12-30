import CHost
import Foundation
import Graphics
import Layers

/// Keeps an invisible page in step with the screen, for screen readers, keyboards and tests.
/// Docs/HostProtocol.md describes what is sent.
@MainActor package final class SemanticTree {
    package static let shared = SemanticTree()

    private struct Node: Equatable {
        var semantics: Semantics, frame: CGRect
        /// Part of something else that a screen reader reads as a whole.
        var isInside = false
        var parts: [String] = []
    }
    private var numbers: [ObjectIdentifier: Int] = [:], last = 1
    private var layers: [Int: Weak] = [:]
    private struct Weak { weak var layer: Layer? }
    private var sent: [Int: Node] = [:], order: [Int] = []
    private var nodes: [(Int, Node)] = []

    package func number(of layer: Layer) -> Int {
        if let n = numbers[ObjectIdentifier(layer)], layers[n]?.layer === layer { return n }
        last += 1
        numbers[ObjectIdentifier(layer)] = last
        layers[last] = Weak(layer: layer)
        return last
    }
    package func layer(_ number: Int) -> Layer? { layers[number]?.layer }

    /// The elements that a finger at a point is on, or whose view it would press.
    package func elements(at point: CGPoint) -> [Int] {
        guard let path = Window.shared.layer.hit(point), let last = path.last else { return [] }
        return order.filter { number in
            guard let layer = layer(number) else { return false }
            return path.contains { $0 === layer } || sequence(first: layer, next: \.superlayer).contains { $0 === last }
        }
    }

    private var isStale = false, updated = -1.0
    /// Sends what changed since the last time. While things move, that is only a few times per second.
    package func frameEnded(_ motion: Motion, isChanged: Bool) {
        if isChanged || motion == .moves { isStale = true }
        if isStale, motion != .moves || LayerClock.now - updated > 0.25 { flush() }
    }
    package func flush() {
        isStale = false
        updated = LayerClock.now
        update(Window.shared.layer)
    }
    /// Remembers what the page's own field shows, so that a rejected edit is put back.
    package func heard(_ value: String, _ layer: Layer) { sent[number(of: layer)]?.semantics.value = value }
    /// Asks the page to do something with the element of a layer.
    package func ask(_ name: String, _ layer: Layer, _ value: String = "") {
        flush()
        var (name, value) = (name, "\(number(of: layer))\u{1F}" + value)
        name.withUTF8 { n in
            value.withUTF8 { v in host_call(n.baseAddress, Int32(n.count), v.baseAddress, Int32(v.count)) }
        }
    }

    private func update(_ root: Layer) {
        let size = root.properties.frame.size
        nodes = []
        _ = walk(root, Matrix(), CGRect(origin: .zero, size: size), Semantics(), isInside: false)
        var message = ""
        func send(_ kind: String, _ fields: [String]) {
            message += (message.isEmpty ? "" : "\u{1E}") + ([kind] + fields).joined(separator: "\u{1F}")
        }
        let new = Dictionary(nodes, uniquingKeysWith: { a, _ in a })
        for id in order where new[id] == nil { send("-", ["\(id)"]) }
        for (id, node) in nodes where sent[id] != node { send("+", ["\(id)"] + fields(node)) }
        let ids = nodes.map(\.0)
        if ids != order { send("=", ids.map(String.init)) }
        sent = new
        order = ids
        if layers.count > 2000 {
            layers = layers.filter { $0.value.layer != nil }
            numbers = numbers.filter { layers[$0.value] != nil }
        }
        if message.isEmpty { return }
        message.withUTF8 { host_describe($0.baseAddress, Int32($0.count)) }
    }

    private func fields(_ n: Node) -> [String] {
        let s = n.semantics
        let i = s.input
        func short(_ v: CGFloat) -> String { String(format: "%.2f", Double(v)) }
        return [
            s.role?.rawValue ?? "", s.label ?? "", s.value ?? "", s.identifier ?? "",
            (s.isSelected ? "s" : "") + (s.isEnabled ? "" : "d") + (n.isInside ? "i" : "")
                + (i?.isMultiline == true ? "m" : "") + (i?.isSecure == true ? "p" : "")
                + (s.isHeader ? "h" : "") + (i?.capitalizes == true ? "c" : "") + (i?.corrects == true ? "k" : ""),
            short(n.frame.minX), short(n.frame.minY), short(n.frame.width), short(n.frame.height),
            i?.face.request ?? "", i.map { "\($0.alignment)" } ?? "", i?.keyboard ?? "", i?.returnKey ?? "",
            i?.content ?? "", s.hint ?? "",
        ]
    }

    /// Returns the texts found, and whether something took what `outer` says.
    private func walk(_ layer: Layer, _ matrix: Matrix, _ visible: CGRect, _ outer: Semantics, isInside: Bool) -> (
        texts: [String], isTaken: Bool
    ) {
        // Nothing around it says more about what is somewhere else, or asks for its texts.
        if let rest = layer.rest, !isInside, outer.label == nil, outer.identifier == nil,
            !matrix(rest).intersects(visible)
        {
            return ([], false)
        }
        let p = layer.properties
        guard !p.isHidden, p.opacity > 0.01 else { return ([], false) }
        let place = matrix.after(p.matrix)
        let box = place(CGRect(origin: .zero, size: p.frame.size))
        var visible = visible
        // iOS also tells about what is scrolled out of a scroll view, as long as it is on the screen.
        if p.clip != nil, !(layer.reaction?.component is ScrollView) {
            visible = visible.intersection(box)
            if visible.isEmpty { return ([], false) }
        }
        if layer.reaction?.semantics?.isHidden == true { return ([], true) }
        var own = layer.reaction?.semantics.map { $0.within(outer) } ?? outer
        if let children = own.children {
            if own.role == nil { own.role = own.trait ?? (children == .combined ? .text : .image) }
        } else if own.role != nil, let trait = own.trait {
            own.role = trait
        }
        let inner = place.after(.move(-p.scroll.x, -p.scroll.y))
        let isShown = box.width > 0 && box.height > 0 && box.intersects(visible)

        if case .text(let t) = p.contents {
            let text = t.layout.runs.map { $0.symbol == nil ? $0.text : "" }.joined()
            var s = own
            if s.role == nil { s.role = s.trait ?? .text }
            if s.role != .text, s.label == nil { s.label = text }
            if s.value == nil { s.value = text }
            if isShown, !text.isEmpty {
                nodes.append(
                    (SemanticTree.shared.number(of: layer), Node(semantics: s, frame: box, isInside: isInside)))
            }
            return ([own.label ?? text], true)
        }
        let isElement = own.role != nil && !isInside
        if own.role == .field {
            if isShown { nodes.append((number(of: layer), Node(semantics: own, frame: box))) }
            return ([], true)
        }
        let at = nodes.count
        let passed = isElement ? Semantics() : own
        if isElement { nodes.append((number(of: layer), Node(semantics: own, frame: box))) }
        var (texts, isTaken) = ([String](), isElement)
        let holds = own.role == .dialog || own.role == .alert || own.role == .menu
        for l in layer.sublayers {
            let (more, takes) = walk(l, inner, visible, passed, isInside: isInside || isElement && !holds)
            texts += more
            if takes { isTaken = true }
        }
        if isElement {
            if own.children != nil {
                if own.children == .ignored { texts = [] }
                let said = own.label ?? own.value ?? texts.joined(separator: ", ")
                if said.isEmpty {
                    nodes.removeSubrange(at...)
                    return ([], true)
                }
                if own.role == .text, own.value == nil { nodes[at].1.semantics.value = said }
            }
            if own.label == nil, !holds, own.role != .text {
                nodes[at].1.semantics.label = texts.joined(separator: ", ")
            }
            if !isShown { nodes.removeSubrange(at...) }
        } else if !isTaken, own.label != nil || own.identifier != nil, layer.reaction?.semantics != nil, isShown {
            var s = own
            s.role = s.trait ?? .image
            nodes.append((number(of: layer), Node(semantics: s, frame: box, isInside: isInside)))
            isTaken = true
        }
        return (own.label.map { [$0] } ?? texts, isTaken)
    }
}
