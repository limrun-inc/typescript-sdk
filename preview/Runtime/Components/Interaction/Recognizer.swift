import Foundation
import Graphics
import Layers

/// A finger on its way over a layer, in the coordinates the layer had when it was touched.
package struct Drag: Sendable {
    package var start = CGPoint.zero, location = CGPoint.zero
    /// In points per second.
    package var velocity = CGSize.zero
    /// The same in the coordinates of the screen.
    package var screenStart = CGPoint.zero, screenLocation = CGPoint.zero, screenVelocity = CGSize.zero
    /// How much farther apart two fingers are than when they landed, how many radians they turned clockwise, and how
    /// much both change in a second.
    package var scale: CGFloat = 1, angle = 0.0, scaleSpeed: CGFloat = 0, angleSpeed = 0.0
    /// The layer's size.
    package var size = CGSize.zero
    package var translation: CGSize { CGSize(width: location.x - start.x, height: location.y - start.y) }
}

/// Watches a finger for one gesture, like UIGestureRecognizer. `Window` decides which one gets the finger.
@MainActor package final class Recognizer {
    package enum Direction: Sendable { case horizontal, vertical }
    package enum Kind: Equatable, Sendable {
        case tap(count: Int)
        /// Held for some seconds without moving farther than a distance.
        case press(seconds: Double, distance: CGFloat)
        /// Moved at least a distance. With a direction, it leaves fingers that move the other way to others.
        case drag(distance: CGFloat, Direction?)
        /// Two fingers moved apart or together by at least a share of their distance.
        case pinch(least: CGFloat)
        /// Two fingers turned by at least some radians.
        case turn(least: Double)

        var isForTwoFingers: Bool {
            switch self {
            case .pinch, .turn: true
            default: false
            }
        }
    }
    package let kind: Kind
    package var changed: (Drag) -> Void, ended: (Drag) -> Void
    /// Called after every touch, however it ended.
    package var reset: () -> Void

    /// Whether it may begin now. One that comes after another in a sequence has to wait.
    package var isReady: () -> Bool

    /// Whether a long press takes the finger from everything else, as one that opens a menu does.
    package var takesFinger = false

    var isActive = false
    var back = Matrix()
    var hold: Task<Void, Never>?

    package init(
        _ kind: Kind, changed: @escaping (Drag) -> Void = { _ in }, ended: @escaping (Drag) -> Void = { _ in },
        reset: @escaping () -> Void = {}, isReady: @escaping () -> Bool = { true }
    ) {
        self.kind = kind
        self.changed = changed
        self.ended = ended
        self.reset = reset
        self.isReady = isReady
    }
    package static func tap(_ count: Int = 1, _ action: @escaping () -> Void) -> Recognizer {
        Recognizer(.tap(count: count), ended: { _ in action() })
    }

    /// Takes over what another recognizer does, and keeps following the same finger.
    func become(_ other: Recognizer) {
        changed = other.changed
        ended = other.ended
        reset = other.reset
        isReady = other.isReady
    }
}
