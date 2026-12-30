import Foundation

/// The radius of each corner, clockwise from the top left.
package struct Corners: Hashable, Sendable {
    package var topLeft, topRight, bottomRight, bottomLeft: CGFloat
    package init(_ topLeft: CGFloat, _ topRight: CGFloat, _ bottomRight: CGFloat, _ bottomLeft: CGFloat) {
        self.topLeft = topLeft
        self.topRight = topRight
        self.bottomRight = bottomRight
        self.bottomLeft = bottomLeft
    }
    package init(_ all: CGFloat) { self.init(all, all, all, all) }
    package var largest: CGFloat { max(topLeft, topRight, bottomRight, bottomLeft) }
    package func grown(by d: CGFloat) -> Corners {
        func grow(_ r: CGFloat) -> CGFloat { r > 0 ? max(0, r + d) : 0 }
        return Corners(grow(topLeft), grow(topRight), grow(bottomRight), grow(bottomLeft))
    }
}

/// What a layer's area looks like. Layers draw, clip and cast shadows with it.
package enum Silhouette: Equatable, Sendable {
    /// `isSmooth` corners start to bend earlier than a circle does, like the ones iOS uses almost everywhere.
    case rounded(Corners, isSmooth: Bool)
    case ellipse
    /// In points from the top left of the layer.
    case outline(Outline, evenOdd: Bool)

    package static let rectangle = Silhouette.rounded(Corners(0), isSmooth: false)
    package static let capsule = Silhouette.rounded(Corners(10_000), isSmooth: true)
    package static func rounded(_ radius: CGFloat) -> Silhouette { .rounded(Corners(radius), isSmooth: true) }
}

extension Silhouette: Blendable {
    package func blended(to end: Silhouette, _ t: Double) -> Silhouette {
        switch (self, end) {
        case (.rounded(let a, _), .rounded(let b, let smooth)):
            .rounded(
                Corners(
                    max(0, a.topLeft.blended(to: b.topLeft, t)), max(0, a.topRight.blended(to: b.topRight, t)),
                    max(0, a.bottomRight.blended(to: b.bottomRight, t)),
                    max(0, a.bottomLeft.blended(to: b.bottomLeft, t))), isSmooth: smooth)
        case (.outline(let a, _), .outline(let b, let evenOdd)): .outline(a.blended(to: b, t), evenOdd: evenOdd)
        default: end
        }
    }
}

extension Silhouette {
    /// Whether a point lies in the shape, when it fills an area of this size.
    package func contains(_ p: CGPoint, in size: CGSize) -> Bool {
        let box = CGRect(origin: .zero, size: size)
        switch self {
        case .rounded(let corners, _):
            guard box.contains(p) else { return false }
            let isLeft = p.x < size.width / 2
            let radius = min(
                p.y < size.height / 2
                    ? isLeft ? corners.topLeft : corners.topRight : isLeft ? corners.bottomLeft : corners.bottomRight,
                min(size.width, size.height) / 2)
            let across = radius - min(p.x, size.width - p.x)
            let down = radius - min(p.y, size.height - p.y)
            return across <= 0 || down <= 0 || hypot(across, down) <= radius
        case .ellipse:
            guard size.width > 0, size.height > 0 else { return false }
            return hypot(p.x / size.width - 0.5, p.y / size.height - 0.5) <= 0.5
        case .outline(let outline, let evenOdd):
            var turns = 0
            var crossings = 0
            for contour in outline.flattened(tolerance: 0.5) {
                // An open line is filled as if it were closed.
                let ends = contour.points.dropFirst() + contour.points.prefix(1)
                for (a, b) in zip(contour.points, ends) where (a.y > p.y) != (b.y > p.y) {
                    guard p.x < a.x + (p.y - a.y) / (b.y - a.y) * (b.x - a.x) else { continue }
                    crossings += 1
                    turns += b.y > a.y ? 1 : -1
                }
            }
            return evenOdd ? crossings % 2 == 1 : turns != 0
        }
    }

    /// How far a point is from the edge of the shape.
    package func distance(to p: CGPoint, in size: CGSize) -> CGFloat {
        switch self {
        case .rounded(let corners, _):
            // Lines are thin, so where the four corners differ, the one nearest to the point is enough.
            let isLeft = p.x < size.width / 2
            let radius = min(
                p.y < size.height / 2
                    ? isLeft ? corners.topLeft : corners.topRight : isLeft ? corners.bottomLeft : corners.bottomRight,
                min(size.width, size.height) / 2)
            let x = abs(p.x - size.width / 2) - size.width / 2 + radius
            let y = abs(p.y - size.height / 2) - size.height / 2 + radius
            return abs(hypot(max(x, 0), max(y, 0)) + min(max(x, y), 0) - radius)
        case .ellipse:
            let r = min(size.width, size.height) / 2
            return abs(hypot(p.x / size.width - 0.5, p.y / size.height - 0.5) * 2 - 1) * r
        case .outline(let outline, _):
            return outline.flattened(tolerance: 0.5).lazy.flatMap { zip($0.points, $0.points.dropFirst()) }
                .map { a, b in
                    let (dx, dy) = (b.x - a.x, b.y - a.y)
                    let length = dx * dx + dy * dy
                    let t = length > 0 ? min(1, max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0
                    return hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
                }.min() ?? .infinity
        }
    }
}
