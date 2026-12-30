import Foundation
import Graphics
import Layers

/// An invisible area that opens one of the page's own pickers. Whatever shows the value lies below it.
@MainActor package final class PagePicker: Component {
    package enum Kind: Sendable { case date, time, color }
    package var kind = Kind.date, value = "", changed: (String) -> Void = { _ in }

    override package init() {
        super.init()
        responder.received = { [weak self] name, value in
            guard let self, name == "input" else { return }
            SemanticTree.shared.heard(value, layer)
            changed(value)
        }
        responder.activated = { [weak self] in
            guard let self else { return }
            SemanticTree.shared.ask("pick", layer)
        }
        responder.setRecognizers([.tap { [weak self] in self?.responder.activate() }])
    }
    override package func layout(_ timing: Timing?) {
        var s = Semantics(kind == .date ? .date : kind == .time ? .time : .color, label: label)
        s.value = value
        s.isEnabled = appearance.isEnabled
        responder.semantics = s
        layer.touchability = appearance.isEnabled ? .solid : .off
    }
}
