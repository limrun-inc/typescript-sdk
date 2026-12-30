import Foundation
import Graphics

/// Moves, turns and scales a layer around a point of its own.
package struct LayerTransform: Equatable, Sendable {
    /// In points, and in shares of the layer's own size.
    package var move = CGSize.zero, shift = CGSize.zero
    package var scale = CGSize(width: 1, height: 1)
    /// In radians, around `axis`. `perspective` makes what comes closer larger.
    package var angle = 0.0, axis = (x: 0.0, y: 0.0, z: 1.0), perspective = 0.0
    package var anchor = CGPoint(x: 0.5, y: 0.5)
    /// Comes before all of the others.
    package var matrix = Matrix()
    package init() {}
    package static let identity = LayerTransform()
    package static func == (a: Self, b: Self) -> Bool {
        a.move == b.move && a.shift == b.shift && a.scale == b.scale && a.angle == b.angle && a.axis == b.axis
            && a.perspective == b.perspective && a.anchor == b.anchor && a.matrix == b.matrix
    }
}

extension LayerTransform: Blendable {
    package func blended(to end: Self, _ t: Double) -> Self {
        var r = end
        r.move = move.blended(to: end.move, t)
        r.shift = shift.blended(to: end.shift, t)
        r.scale = scale.blended(to: end.scale, t)
        r.angle = angle.blended(to: end.angle, t)
        r.perspective = perspective.blended(to: end.perspective, t)
        r.anchor = anchor.blended(to: end.anchor, t)
        r.matrix = matrix.blended(to: end.matrix, t)
        if end.angle == 0 { r.axis = axis }
        return r
    }
}

package struct Shadow: Equatable, Sendable {
    /// `blur` is the standard deviation in points.
    package var color: RGBA, blur: CGFloat, offset: CGSize
    package init(color: RGBA, blur: CGFloat, offset: CGSize = .zero) {
        self.color = color
        self.blur = blur
        self.offset = offset
    }
}

/// Changes how a layer looks after it and everything in it are drawn.
package enum Filter: Equatable, Sendable {
    case blur(CGFloat)
    case brightness(Double), contrast(Double), saturation(Double), grayscale(Double), hueRotation(Double), invert(
        Double)
    /// Each part of the color times the same part of this one.
    case multiply(RGBA)
    /// Paints what is at least and at most this opaque with one color, and nothing else.
    case alphaThreshold(min: Double, max: Double, RGBA)
    case shader(ShaderEffect)

    /// How far outside of a layer it can still draw, in points.
    var reach: CGSize {
        switch self {
        case .blur(let b): CGSize(width: b * 3, height: b * 3)
        case .shader(let effect): effect.reach
        default: .zero
        }
    }
}

package enum Blend: Int, Equatable, Sendable {
    case normal, multiply, screen, overlay, darken, lighten, colorDodge, colorBurn, softLight, hardLight, difference
    case exclusion, hue, saturation, color, luminosity, plusLighter, plusDarker, sourceAtop, destinationOver
    case destinationOut
}

package struct Stroke: Equatable, Sendable {
    package enum Cap: Sendable { case butt, round, square }
    package enum Join: Sendable { case miter, round, bevel }
    package var width: CGFloat, cap = Cap.butt, join = Join.miter
    /// How far a sharp corner may reach, in widths of the line, before it is cut off.
    package var miterLimit: CGFloat = 10
    package var dash: [CGFloat] = [], phase: CGFloat = 0
    /// Shares of the outline's length that the line starts and ends at.
    package var start = 0.0, end = 1.0
    /// Keeps the whole line within the outline instead of centering it on it.
    package var isInside = false
    package init(width: CGFloat) { self.width = width }
}

/// What a layer itself shows, below its sublayers.
package enum Contents: Equatable, Sendable {
    case none
    case fill(Silhouette, Fill)
    case stroke(Silhouette, Fill, Stroke)
    case text(TextContents)
    /// The box of the drawing fills the layer.
    case symbol(SymbolDrawing, Fill)
    case image(ImageContents)
    /// A texture that something else draws into. It says when it changed through `LayerClock.needsDisplay`.
    case texture(Int, isOpaque: Bool)
    /// A material that shows what lies behind it: see Materials.
    case material(Silhouette, Material)
    /// Many shapes, drawn over each other in order.
    case drawing([Mark])

    var textScale: CGFloat { if case .text(let t) = self { t.scale } else { 1 } }
}

/// One shape of a drawing, in the layer's coordinates.
package struct Mark: Equatable, Sendable {
    package var outline: Outline, isEvenOdd = false
    /// Gradients have their points in the layer's coordinates too.
    package var fill: Fill
    /// Draws along the outline instead of filling it.
    package var stroke: Stroke?
    package init(_ outline: Outline, _ fill: Fill, stroke: Stroke? = nil, isEvenOdd: Bool = false) {
        self.outline = outline
        self.fill = fill
        self.stroke = stroke
        self.isEvenOdd = isEvenOdd
    }
}

package struct TextContents: Equatable, Sendable {
    /// `alignment` goes from 0, leading, to 1, trailing. `scale` shrinks text that must fit.
    package var layout: TextLayout, fill: Fill, alignment: CGFloat, scale: CGFloat
    /// Whether text at rest moves by up to half a pixel to be sharp. Letters that are layers of their own would move
    /// apart, each its own way.
    package var isOnPixels = true
    package init(_ layout: TextLayout, fill: Fill, alignment: CGFloat = 0, scale: CGFloat = 1) {
        self.layout = layout
        self.fill = fill
        self.alignment = alignment
        self.scale = scale
    }
}

package struct ImageContents: Equatable, Sendable {
    package var url: String
    /// What the app read or made itself, instead of an address.
    package private(set) var picture: Picture?
    /// Paints the image's opaque parts with this instead of showing its colors.
    package var tint: Fill?
    /// The size of one tile, or nil to stretch the image over the layer.
    package var tile: CGSize?
    package var isPixelated = false
    package init(url: String) { self.url = url }
    package init(_ picture: Picture) {
        url = picture.address
        self.picture = picture
    }
}

/// Everything about a layer that can be set and animated.
package struct LayerProperties: Equatable, Sendable {
    /// In the coordinates of the layer around it.
    package var frame = CGRect.zero
    package var opacity = 1.0
    package var transform = LayerTransform.identity
    package var contents = Contents.none
    /// Cuts off the contents and sublayers.
    package var clip: Silhouette?
    package var shadow: Shadow?
    package var filters: [Filter] = []
    package var blend = Blend.normal
    /// How far the sublayers are moved up and left, for scrolling.
    package var scroll = CGPoint.zero
    package var isHidden = false
    /// Draws the layer as one picture, so its parts do not show through each other.
    package var isGroup = false
    package init() {}
    package init(frame: CGRect, contents: Contents = .none) {
        self.frame = frame
        self.contents = contents
    }
}

extension Contents: Blendable {
    package func blended(to end: Contents, _ t: Double) -> Contents {
        switch (self, end) {
        case (.fill(let a, let p), .fill(let b, let q)): return .fill(a.blended(to: b, t), p.blended(to: q, t))
        case (.stroke(let a, let p, let s), .stroke(let b, let q, var e)):
            e.width = max(0, s.width.blended(to: e.width, t))
            e.start = s.start.blended(to: e.start, t)
            e.end = s.end.blended(to: e.end, t)
            e.phase = s.phase.blended(to: e.phase, t)
            return .stroke(a.blended(to: b, t), p.blended(to: q, t), e)
        case (.text(let a), .text(var b)):
            b.fill = a.fill.blended(to: b.fill, t)
            b.scale = a.scale.blended(to: b.scale, t)
            return .text(b)
        case (.symbol(_, let p), .symbol(let drawing, let q)):
            return .symbol(drawing, p.blended(to: q, t))
        case (.material(let a, let m), .material(let b, let n)):
            return .material(a.blended(to: b, t), m.blended(to: n, t))
        default: return end
        }
    }
}

extension [Filter] {
    package func blended(to end: [Filter], _ t: Double) -> [Filter] {
        func neutral(_ f: Filter) -> Filter {
            switch f {
            case .blur: .blur(0)
            case .brightness: .brightness(0)
            case .contrast: .contrast(1)
            case .saturation: .saturation(1)
            case .grayscale: .grayscale(0)
            case .hueRotation: .hueRotation(0)
            case .invert: .invert(0)
            case .multiply: .multiply(RGBA(1, 1, 1, 1))
            case .alphaThreshold, .shader: f
            }
        }
        let a = isEmpty ? end.map(neutral) : self
        let b = end.isEmpty ? map(neutral) : end
        guard a.count == b.count else { return end }
        return zip(a, b).map { x, y in
            switch (x, y) {
            case (.blur(let p), .blur(let q)): .blur(Swift.max(0, p.blended(to: q, t)))
            case (.brightness(let p), .brightness(let q)): .brightness(p.blended(to: q, t))
            case (.contrast(let p), .contrast(let q)): .contrast(p.blended(to: q, t))
            case (.saturation(let p), .saturation(let q)): .saturation(p.blended(to: q, t))
            case (.grayscale(let p), .grayscale(let q)): .grayscale(p.blended(to: q, t))
            case (.hueRotation(let p), .hueRotation(let q)): .hueRotation(p.blended(to: q, t))
            case (.invert(let p), .invert(let q)): .invert(p.blended(to: q, t))
            case (.multiply(let p), .multiply(let q)): .multiply(p.blended(to: q, t))
            case (.shader(let p), .shader(let q)): .shader(p.blended(to: q, t))
            default: y
            }
        }
    }
}
