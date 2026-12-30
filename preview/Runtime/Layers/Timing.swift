import Foundation

/// How a change plays out over time.
package struct Timing: Equatable, Sendable {
    package enum Curve: Equatable, Sendable {
        /// A spring that would take `duration` for one swing. Bounce 0 stops without swinging past the end.
        case spring(duration: Double, bounce: Double)
        case bezier(Double, Double, Double, Double)
    }
    package var curve: Curve, duration: Double, delay = 0.0, speed = 1.0, repeats = 1.0, reverses = false

    package init(_ curve: Curve, duration: Double) {
        self.curve = curve
        self.duration = duration
    }
    package static func spring(_ duration: Double, bounce: Double = 0) -> Timing {
        let damping = max(0.05, 1 - bounce)
        let frequency = 2 * Double.pi / max(0.05, duration)
        // Until less than a thousandth is left.
        let settled = damping >= 1 ? 9.23 / frequency : 6.9 / (damping * frequency)
        return Timing(.spring(duration: duration, bounce: bounce), duration: min(8, settled))
    }
    package static func linear(_ duration: Double) -> Timing { Timing(.bezier(0, 0, 1, 1), duration: duration) }
    package static func easeInOut(_ duration: Double) -> Timing {
        Timing(.bezier(0.42, 0, 0.58, 1), duration: duration)
    }
    package static func easeOut(_ duration: Double) -> Timing { Timing(.bezier(0, 0, 0.58, 1), duration: duration) }

    /// Seconds until nothing changes any more.
    package var total: Double { delay + duration * repeats / speed }

    /// The share of the change that is done after some seconds.
    package func progress(at seconds: Double) -> Double {
        let time = (seconds - delay) * speed
        if time <= 0 { return 0 }
        if time >= duration * repeats {
            return reverses && Int(repeats) % 2 == 0 ? 0 : 1
        }
        let round = Int(time / duration)
        let part = time - Double(round) * duration
        return reverses && round % 2 == 1 ? value(duration - part) : value(part)
    }

    private func value(_ t: Double) -> Double {
        switch curve {
        case .spring(let duration, let bounce):
            let damping = max(0.05, 1 - bounce)
            let w = 2 * Double.pi / max(0.05, duration)
            if damping >= 1 { return 1 - exp(-w * t) * (1 + w * t) }
            let wd = w * (1 - damping * damping).squareRoot()
            return 1 - exp(-damping * w * t) * (cos(wd * t) + damping * w / wd * sin(wd * t))
        case .bezier(let x1, let y1, let x2, let y2):
            let x = t / duration
            func at(_ a: Double, _ b: Double, _ s: Double) -> Double {
                let u = 1 - s
                return 3 * u * u * s * a + 3 * u * s * s * b + s * s * s
            }
            var (low, high) = (0.0, 1.0)
            for _ in 0..<24 {
                let middle = (low + high) / 2
                if at(x1, x2, middle) < x { low = middle } else { high = middle }
            }
            return at(y1, y2, (low + high) / 2)
        }
    }
}
