import Foundation
import Graphics
import Layers

/// What a layer does when it is touched, and what it says about itself. Like UIResponder with UIAccessibility.
@MainActor package final class Responder {
    package private(set) weak var layer: Layer?
    package private(set) var recognizers: [Recognizer] = []
    package var semantics: Semantics?
    /// The component this layer belongs to.
    package weak var component: Component?
    package var hovered: ((Bool) -> Void)?
    /// Called for a click with the second mouse button.
    package var menuRequested: (() -> Void)?
    /// Takes what is dragged here.
    package var drop: DropTarget?
    /// What keyboards and screen readers do in place of a tap. Without it, the tap recognizer is called.
    package var activated: (() -> Void)?
    /// Called for the page's own events, such as typing.
    package var received: ((_ name: String, _ value: String) -> Void)?
    /// Called when a finger lands here or on something in it. Returns whether that is all this touch should do.
    package var touched: (() -> Bool)?
    /// Whether its gestures come before those of what is in it, or go along with those of others.
    package enum Rank: Sendable { case normal, first, along }
    package var rank = Rank.normal
    /// How far outside of what it shows a finger still means it, in points.
    package var reach: CGFloat = 0
    /// Called with whether a finger that could still tap this is down.
    package var pressed: ((Bool) -> Void)?
    /// How the layer looks while it is pressed.
    package var pressedLook: ((inout LayerProperties) -> Void)?

    private var isPressed = false
    private var rest = LayerProperties()

    package init() {}

    package func attach(to layer: Layer) {
        self.layer = layer
        layer.responder = self
    }

    /// A gesture that is under way goes on with the new recognizer of its kind.
    package func setRecognizers(_ new: [Recognizer]) {
        recognizers = new.enumerated().map { i, r in
            guard i < recognizers.count, recognizers[i].kind == r.kind else { return r }
            recognizers[i].become(r)
            return recognizers[i]
        }
    }

    /// Sets how the layer looks when it is not pressed.
    package func setProperties(_ new: LayerProperties, _ timing: Timing?) {
        rest = new
        var shown = new
        if isPressed { pressedLook?(&shown) }
        layer?.set(shown, timing)
    }

    func setPressed(_ on: Bool) {
        guard on != isPressed else { return }
        isPressed = on
        pressed?(on)
        guard let pressedLook else { return }
        var shown = rest
        if on { pressedLook(&shown) }
        layer?.set(shown, on ? nil : .easeOut(0.25))
    }

    /// What a tap does, for keyboards and screen readers. Returns whether it does something.
    @discardableResult package func activate() -> Bool {
        if let activated {
            activated()
            return true
        }
        guard let tap = recognizers.first(where: { $0.kind == .tap(count: 1) }) else { return false }
        tap.ended(Drag())
        return true
    }
}

extension Layer {
    /// Does what a tap here does, or on the closest thing around it that a tap means something to.
    package func activate() {
        for layer in sequence(first: self, next: \.superlayer) where layer.reaction?.activate() == true { return }
    }
    package var reaction: Responder? { responder as? Responder }
}
