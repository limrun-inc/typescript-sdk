import Foundation
import Graphics
import Layers

/// What a layer means to people who cannot see it, and to tests.
package struct Semantics: Equatable, Sendable {
    package enum Role: String, Sendable {
        case text, button, link, tab, toggle = "switch", slider, progress = "progressbar", image = "img"
        case dialog, alert = "alertdialog", menu, field, date, time, color
        /// A web page, whose number is the value.
        case web
    }
    package var role: Role?, label: String?, value: String?, identifier: String?
    package var hint: String?
    package var isSelected = false, isEnabled = true, isHeader = false
    /// Leaves out the layer and everything in it.
    package var isHidden = false
    /// Makes one element of the layer and everything in it, which reads as `label`, or as what is in it.
    package var children: Children?
    package enum Children: Sendable { case ignored, combined }
    /// What it is instead of what it would be by itself.
    package var trait: Role?
    /// How a field takes text.
    package var input: Input?
    package struct Input: Equatable, Sendable {
        package var isMultiline = false, isSecure = false, face: FontFace, alignment: CGFloat = 0
        package var keyboard = "text", returnKey = "", content = "off", capitalizes = true, corrects = true
        package init(face: FontFace) { self.face = face }
    }
    package init(_ role: Role? = nil, label: String? = nil) {
        self.role = role
        self.label = label
    }
    /// Adds what a layer around this one says about it, which goes first.
    func within(_ outer: Semantics) -> Semantics {
        var s = self
        s.role = outer.role ?? role
        s.label = outer.label ?? label
        s.value = outer.value ?? value
        s.identifier = outer.identifier ?? identifier
        s.hint = outer.hint ?? hint
        s.trait = outer.trait ?? trait
        s.isHeader = outer.isHeader || isHeader
        s.isSelected = outer.isSelected || isSelected
        s.isEnabled = outer.isEnabled && isEnabled
        return s
    }
}
