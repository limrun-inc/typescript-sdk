import Foundation

/// How content goes on after the finger lets go, along one axis. Distances are points, times seconds.
struct ScrollMotion {
    /// The share of its speed that content keeps every millisecond: UIScrollView's normal deceleration rate.
    static let rate = 0.998

    private enum Part {
        case slide(from: Double, speed: Double)
        /// A spring without bounce around `rest`.
        case spring(from: Double, speed: Double, rest: Double, stiffness: Double)
        /// From rest to rest, without a finger.
        case glide(from: Double, rest: Double)
    }
    private static let glideTime = 0.35
    private var parts: [(start: Double, Part)] = []
    private(set) var end = 0.0, rest = 0.0

    /// Slides until friction stops it, and springs back from beyond the edges.
    init(at offset: Double, speed: Double, within range: ClosedRange<Double>, start: Double) {
        let friction = -log(Self.rate) * 1000
        if !range.contains(offset) {
            self = ScrollMotion(
                from: offset, speed: speed, to: offset < range.lowerBound ? range.lowerBound : range.upperBound,
                start: start)
            return
        }
        rest = offset + speed / friction
        parts = [(start, .slide(from: offset, speed: speed))]
        if range.contains(rest) {
            end = start + max(0, log(max(1, abs(speed) / 6))) / friction
            return
        }
        // The moment it reaches the edge, a spring takes over at the speed that is left.
        let edge = rest < range.lowerBound ? range.lowerBound : range.upperBound
        let share = 1 - (edge - offset) * friction / speed
        let hit = start - log(max(1e-6, share)) / friction
        parts.append((hit, .spring(from: edge, speed: speed * share, rest: edge, stiffness: 14)))
        rest = edge
        end = hit + 0.7
    }
    /// Goes to a place, as when a page snaps.
    init(from offset: Double, speed: Double, to rest: Double, stiffness: Double = 11, start: Double) {
        parts = [(start, .spring(from: offset, speed: speed, rest: rest, stiffness: stiffness))]
        self.rest = rest
        end = start + 9 / stiffness
    }
    /// Goes to a place because the app asks for it.
    init(gliding offset: Double, to rest: Double, start: Double) {
        parts = [(start, .glide(from: offset, rest: rest))]
        self.rest = rest
        end = start + Self.glideTime
    }
    func offset(at time: Double) -> Double {
        guard time < end, let (start, part) = parts.last(where: { $0.start <= time }) ?? parts.first else {
            return rest
        }
        let t = max(0, time - start)
        switch part {
        case .slide(let from, let speed):
            let friction = -log(Self.rate) * 1000
            return from + speed / friction * (1 - exp(-friction * t))
        case .spring(let from, let speed, let rest, let w):
            let a = from - rest
            return rest + (a + (speed + w * a) * t) * exp(-w * t)
        case .glide(let from, let rest):
            return rest + (from - rest) * (1 + cos(.pi * min(1, t / Self.glideTime))) / 2
        }
    }
    /// How far content follows a finger that pulls it past its end.
    static func stretched(_ distance: Double, over size: Double) -> Double {
        let size = max(1, size)
        return (1 - 1 / (abs(distance) * 0.55 / size + 1)) * size * (distance < 0 ? -1 : 1)
    }
}
