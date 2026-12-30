import Foundation
import Graphics

/// What was drawn into a picture, step by step, for the page to repeat. Web/loader/sketch.js does.
package struct Sketch: Sendable {
    package enum Step: Sendable {
        case save, restore
        /// Goes on top of the transforms before it: a, b, c, d, x, y.
        case transform([CGFloat])
        case clip(Outline, isEvenOdd: Bool)
        case fill(Outline, Fill, isEvenOdd: Bool)
        case stroke(Outline, Fill, Stroke)
        case clear(CGRect)
        case image(Picture, CGRect, isPixelated: Bool)
        /// Starts at the beginning of its baseline.
        case text(String, FontFace, Fill, CGPoint)
        case opacity(Double)
        /// A name from the browser's `globalCompositeOperation`.
        case blend(String)
        case shadow(Shadow?)
        /// What follows is drawn as one picture and then put here.
        case beginGroup, endGroup
        /// Changes what is drawn next, as the CSS property `filter` does. Ends with the saved state around it.
        case filter(String)
    }
    package var size: CGSize, steps: [Step]
    package init(size: CGSize, steps: [Step] = []) {
        self.size = size
        self.steps = steps
    }

    var pictures: [Picture] {
        steps.compactMap { if case .image(let picture, _, _) = $0 { picture } else { nil } }
    }

    /// The numbers match `steps` in sketch.js.
    func encoded() -> [UInt8] {
        var list = CommandList()
        for step in steps {
            switch step {
            case .save: list.add(1)
            case .restore: list.add(2)
            case .transform(let parts):
                list.add(3)
                for part in parts { list.add(Double(part)) }
            case .clip(let outline, let isEvenOdd):
                list.add(4)
                list.add(isEvenOdd ? 1 : 0)
                list.add(outline)
            case .fill(let outline, let fill, let isEvenOdd):
                list.add(5)
                list.add(isEvenOdd ? 1 : 0)
                list.add(outline)
                list.add(fill)
            case .stroke(let outline, let fill, let stroke):
                list.add(6)
                list.add(outline)
                list.add(fill)
                list.add(Double(stroke.width))
                list.add(stroke.cap == .butt ? 0 : stroke.cap == .round ? 1 : 2)
                list.add(stroke.join == .miter ? 0 : stroke.join == .round ? 1 : 2)
                list.add(Double(stroke.miterLimit))
                list.add(Double(stroke.phase))
                list.add(stroke.dash.count)
                for part in stroke.dash { list.add(Double(part)) }
            case .clear(let area):
                list.add(7)
                list.add(area)
            case .image(let picture, let area, let isPixelated):
                list.add(8)
                list.add(picture.shared())
                list.add(area)
                list.add(isPixelated ? 1 : 0)
            case .text(let text, let face, let fill, let start):
                list.add(9)
                list.add(face.request)
                list.add(text)
                list.add(fill)
                list.add(start)
            case .opacity(let share):
                list.add(10)
                list.add(share)
            case .blend(let name):
                list.add(11)
                list.add(name)
            case .shadow(let shadow):
                list.add(12)
                list.add(shadow?.color ?? RGBA(0, 0, 0, 0))
                list.add(Double(shadow?.blur ?? 0))
                list.add(Double(shadow?.offset.width ?? 0))
                list.add(Double(shadow?.offset.height ?? 0))
            case .beginGroup: list.add(13)
            case .endGroup: list.add(14)
            case .filter(let name):
                list.add(15)
                list.add(name)
            }
        }
        return list.bytes
    }
}

extension CommandList {
    fileprivate mutating func add(_ p: CGPoint) {
        add(Double(p.x))
        add(Double(p.y))
    }
    fileprivate mutating func add(_ r: CGRect) {
        add(r.origin)
        add(Double(r.width))
        add(Double(r.height))
    }
    fileprivate mutating func add(_ c: RGBA) { for part in [c.r, c.g, c.b, c.a] { add(part) } }
    fileprivate mutating func add(_ outline: Outline) {
        add(outline.steps.count)
        for step in outline.steps {
            switch step {
            case .move(let p):
                add(0)
                add(p)
            case .line(let p):
                add(1)
                add(p)
            case .quad(let p, let control):
                add(2)
                add(control)
                add(p)
            case .cubic(let a, let b, let p):
                add(3)
                add(a)
                add(b)
                add(p)
            case .close: add(4)
            }
        }
    }
    /// Gradients have their points in the coordinates of the sketch.
    fileprivate mutating func add(_ fill: Fill) {
        switch fill {
        case .color(let color):
            add(0)
            add(color)
        case .gradient(let gradient):
            switch gradient.kind {
            case .radial(let center, let start, let end):
                add(2)
                add(center)
                add(Double(start))
                add(Double(end))
            case .linear(let start, let end):
                add(1)
                add(start)
                add(end)
            default:
                add(0)
                return add(gradient.stops.first?.color ?? RGBA(0, 0, 0, 0))
            }
            add(gradient.stops.count)
            for stop in gradient.stops {
                add(stop.at)
                add(stop.color)
            }
        }
    }
}
