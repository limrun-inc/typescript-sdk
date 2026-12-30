import Foundation

/// A symbol from the page's set, in one weight.
package struct SymbolDrawing: Hashable, Sendable {
    package var name: String
    /// The part of the 56-unit square around the symbol that holds it.
    package var box: CGRect
    /// By how many of these units its lines are thicker than in the set, or thinner if negative.
    package var thickening: CGFloat = 0
    package init(name: String, box: CGRect) { (self.name, self.box) = (name, box) }
}
