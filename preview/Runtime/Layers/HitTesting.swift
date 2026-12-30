import Foundation
import Graphics

/// How a layer takes part in finding what a finger touches.
package enum Touchability: Sendable {
    /// Can be touched where it shows something.
    case normal
    /// Neither the layer nor what is in it can be touched.
    case off
    /// Can be touched anywhere in its frame.
    case solid
    /// It and what is in it can be touched within a shape, and nowhere else.
    case within(Silhouette, CGRect)
}

extension Layer {
    /// The layers at a point, from this one to the frontmost, or nil if nothing is there. `point` is in the coordinates
    /// of the layer around this one.
    package func hit(_ point: CGPoint) -> [Layer]? {
        if let rest, !rest.contains(point) { return nil }
        let p = presentation
        if case .off = touchability { return nil }
        guard !p.isHidden, p.opacity > 0, let back = p.matrix.inverse else { return nil }
        let inside = back(point)
        let box = CGRect(origin: .zero, size: p.frame.size)
        if let clip = p.clip, !clip.contains(inside, in: box.size) { return nil }
        if case .within(let shape, let area) = touchability {
            let place = CGPoint(x: inside.x - area.minX, y: inside.y - area.minY)
            guard shape.contains(place, in: area.size) else { return nil }
        }
        let scrolled = CGPoint(x: inside.x + p.scroll.x, y: inside.y + p.scroll.y)
        for l in sublayers.reversed() {
            if let path = l.hit(scrolled) { return [self] + path }
        }
        switch touchability {
        case .off: return nil
        case .within: return [self]
        case .solid: return box.contains(inside) ? [self] : nil
        case .normal: return p.contents.covers(inside, in: box.size) ? [self] : nil
        }
    }

    /// From the layer's coordinates to the screen's, as it looks right now.
    package var screenMatrix: Matrix {
        let own = presentation.matrix
        guard let up = superlayer else { return own }
        let scroll = up.presentation.scroll
        return up.screenMatrix.after(.move(-scroll.x, -scroll.y)).after(own)
    }
}

extension Contents {
    /// Everything that is drawn for a layer with this box, without its shadow.
    func extent(in box: CGRect) -> CGRect {
        func points(_ o: Outline) -> CGRect {
            o.flattened(tolerance: 1).flatMap(\.points).reduce(box) { $0.union(CGRect(origin: $1, size: .zero)) }
        }
        switch self {
        case .stroke(let shape, _, let stroke):
            var area = box
            if case .outline(let o, _) = shape { area = points(o) }
            return area.insetBy(dx: -stroke.width, dy: -stroke.width)
        case .fill(.outline(let o, _), _): return points(o)
        case .text(let text):
            // Text that does not fit goes past its frame.
            let (width, height) = (text.layout.size.width * text.scale, text.layout.size.height * text.scale)
            return box.insetBy(dx: -6 - max(0, width - box.width), dy: -4 - max(0, height - box.height) / 2)
        case .material(_, .glass(let glass)): return glass.extent(box)
        default: return box
        }
    }
    /// Whether something is drawn at a point of a layer, however faint. Texts, images and symbols fill their frame.
    fileprivate func covers(_ point: CGPoint, in size: CGSize) -> Bool {
        let isInBox = CGRect(origin: .zero, size: size).contains(point)
        switch self {
        case .none: return false
        case .text, .symbol, .image, .texture, .drawing: return isInBox
        case .material(let shape, _): return shape.contains(point, in: size)
        case .fill(let shape, let fill): return !fill.isClear && shape.contains(point, in: size)
        case .stroke(let shape, let fill, let stroke):
            guard !fill.isClear else { return false }
            let near = stroke.width / 2
            return shape.distance(to: point, in: size) <= near
        }
    }
}
