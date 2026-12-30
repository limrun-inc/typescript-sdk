import Foundation
import Graphics
import Layers

/// What components take from the things around them, like UITraitCollection.
package struct Appearance: Equatable, Sendable {
    package var isDark = false, tint = SystemColor.blue.light, isEnabled = true
    package init() {}
    package func pick(_ c: SystemColor) -> RGBA { isDark ? c.dark : c.light }
}

/// A native control or a piece of the system's chrome, like UIView. It owns a layer and keeps it up to date.
///
/// To add one: subclass this, draw in `layout`, answer `sizeThatFits`, and add recognizers to `responder`.
/// Docs/Components.md has an example.
@MainActor package class Component {
    package let layer = Layer()
    package let responder = Responder()
    package var appearance = Appearance()
    /// What screen readers call it.
    package var label: String?
    /// The layer for one of the things that the app puts into the component, such as the label of a tab.
    package func host(_ index: Int) -> Layer { layer }
    package var size: CGSize { layer.properties.frame.size }

    package init() {
        responder.attach(to: layer)
        responder.component = self
    }

    package func sizeThatFits(width: CGFloat?, height: CGFloat?) -> CGSize {
        CGSize(width: width ?? 10, height: height ?? 10)
    }
    /// Places and draws everything for the current size and state. Changes animate when there is a timing.
    package func layout(_ timing: Timing?) {}
}

/// Colors that differ between light and dark appearance.
package struct SystemColor: Sendable {
    package var light: RGBA, dark: RGBA
    package init(_ light: RGBA, _ dark: RGBA) {
        self.light = light
        self.dark = dark
    }
    package static let blue = SystemColor(RGBA(hex: 0x0088FF), RGBA(hex: 0x0091FF)),
        green = SystemColor(RGBA(hex: 0x34C759), RGBA(hex: 0x30D158)),
        label = SystemColor(.black, .white),
        /// Behind controls, from the strongest to the weakest.
        fill = SystemColor(RGBA(hex: 0x787880, 0.2), RGBA(hex: 0x787880, 0.36)),
        switchOff = SystemColor(RGBA(hex: 0xC5C5C7), RGBA(hex: 0x5A5A5E)),
        weakFill = SystemColor(RGBA(hex: 0x767680, 0.12), RGBA(hex: 0x767680, 0.24)),
        placeholder = SystemColor(RGBA(hex: 0x3C3C43, 0.3), RGBA(hex: 0xEBEBF5, 0.3)),
        separator = SystemColor(RGBA(hex: 0x3C3C43, 0.29), RGBA(hex: 0x545458, 0.6))
}
