import Foundation
import Graphics
import Layers

public struct CAEmitterLayerEmitterShape: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let point = Self(rawValue: "point"), line = Self(rawValue: "line"),
        rectangle = Self(rawValue: "rectangle"), cuboid = Self(rawValue: "cuboid"), circle = Self(rawValue: "circle"),
        sphere = Self(rawValue: "sphere")
}
public struct CAEmitterLayerEmitterMode: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let points = Self(rawValue: "points"), outline = Self(rawValue: "outline"),
        surface = Self(rawValue: "surface"), volume = Self(rawValue: "volume")
}
public struct CAEmitterLayerRenderMode: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let unordered = Self(rawValue: "unordered"), oldestFirst = Self(rawValue: "oldestFirst"),
        oldestLast = Self(rawValue: "oldestLast"), backToFront = Self(rawValue: "backToFront"),
        additive = Self(rawValue: "additive")
}

/// One kind of particle, such as snowflakes.
open class CAEmitterCell: NSObject, @unchecked Sendable {
    open var name: String?, isEnabled = true
    /// A `CGImage`.
    open var contents: Any?, contentsScale: CGFloat = 1
    open var birthRate: Float = 0, lifetime: Float = 0, lifetimeRange: Float = 0
    open var velocity: CGFloat = 0, velocityRange: CGFloat = 0, xAcceleration: CGFloat = 0, yAcceleration: CGFloat = 0,
        zAcceleration: CGFloat = 0
    open var emissionLongitude: CGFloat = 0, emissionLatitude: CGFloat = 0, emissionRange: CGFloat = 0
    open var scale: CGFloat = 1, scaleRange: CGFloat = 0, scaleSpeed: CGFloat = 0
    open var spin: CGFloat = 0, spinRange: CGFloat = 0
    open var color: CGColor? = CGColor(red: 1, green: 1, blue: 1, alpha: 1)
    open var redRange: Float = 0, greenRange: Float = 0, blueRange: Float = 0, alphaRange: Float = 0
    open var redSpeed: Float = 0, greenSpeed: Float = 0, blueSpeed: Float = 0, alphaSpeed: Float = 0
    /// Particles that particles give off. The preview leaves them out.
    open var emitterCells: [CAEmitterCell]?
}

/// Gives off particles, for confetti and snow.
open class CAEmitterLayer: CALayer, @unchecked Sendable {
    open var emitterCells: [CAEmitterCell]? { didSet { _viewChanged() } }
    open var birthRate: Float = 1 { didSet { _viewChanged(from: oldValue, to: birthRate) } }
    open var lifetime: Float = 1 { didSet { _viewChanged(from: oldValue, to: lifetime) } }
    open var emitterPosition = CGPoint.zero, emitterSize = CGSize.zero, emitterShape = CAEmitterLayerEmitterShape.point
    open var emitterZPosition: CGFloat = 0, emitterDepth: CGFloat = 0, emitterMode = CAEmitterLayerEmitterMode.volume
    open var renderMode = CAEmitterLayerRenderMode.unordered
    open var velocity: Float = 1, scale: Float = 1, spin: Float = 1, seed: UInt32 = 0, preservesDepth = false
    /// Particles are there from the start, unless this says when the first one comes.
    open var beginTime: CFTimeInterval = 0

    /// A particle that has been given off. Where it is depends on nothing but its age.
    struct Particle {
        let number: Int, picture: ImageContents, size: CGSize, born: Double, life: Double, start: CGPoint
        let velocity: CGPoint, acceleration: CGPoint, scale: CGFloat, growth: CGFloat, spin: CGFloat, alpha: Double,
            fading: Double

        func center(_ age: CGFloat) -> CGPoint {
            CGPoint(
                x: start.x + velocity.x * age + acceleration.x * age * age / 2,
                y: start.y + velocity.y * age + acceleration.y * age * age / 2)
        }
    }
    private var particles: [Particle] = [], count = 0, last: Double?
    /// How many particles of each kind are due, with the part of the next one.
    private var due: [ObjectIdentifier: Double] = [:]
    /// Each is a layer of its own, and a view has numbers for only so many.
    private static let most = 900

    /// The particles to show now, each with its age.
    func shown(at now: Double) -> [(Particle, age: Double)] {
        let cells = (emitterCells ?? []).filter { $0.isEnabled && $0.lifetime > 0 }
        let longest = cells.map { Double($0.lifetime + $0.lifetimeRange) }.max() ?? 0
        let start = last ?? (beginTime > 0 ? now : now - longest * Double(lifetime))
        last = now
        particles.removeAll { now - $0.born >= $0.life }
        for cell in cells {
            let rate = Double(cell.birthRate * birthRate)
            guard rate > 0, now > start, let image = cell.contents as? CGImage else { continue }
            var waiting = due[ObjectIdentifier(cell), default: 1] + (now - start) * rate
            while waiting >= 1 {
                waiting -= 1
                if let new = particle(cell, image, born: now - waiting / rate), now - new.born < new.life {
                    particles.append(new)
                }
            }
            due[ObjectIdentifier(cell)] = waiting
        }
        return particles.map { ($0, now - $0.born) }
    }
    var isGivingOff: Bool {
        !particles.isEmpty
            || (birthRate > 0 && lifetime > 0 && emitterCells?.contains { $0.birthRate > 0 && $0.lifetime > 0 } == true)
    }

    private func particle(_ cell: CAEmitterCell, _ image: CGImage, born: Double) -> Particle? {
        guard particles.count < Self.most else { return nil }
        func about(_ value: CGFloat, _ range: CGFloat) -> CGFloat { value + range * .random(in: -0.5...0.5) }
        let way = about(cell.emissionLongitude, cell.emissionRange)
        let speed = about(cell.velocity, cell.velocityRange) * CGFloat(velocity)
        let color = (cell.color ?? CGColor(red: 1, green: 1, blue: 1, alpha: 1)).rgba
        var picture = ImageContents(image.picture)
        func mixed(_ part: Double, _ range: Float) -> Double {
            min(1, max(0, part + Double(range) * .random(in: -0.5...0.5)))
        }
        // iOS multiplies the picture with the color. Pictures that are given one are white, as a rule.
        let tint = RGBA(
            mixed(color.r, cell.redRange), mixed(color.g, cell.greenRange), mixed(color.b, cell.blueRange), 1)
        if tint != RGBA(1, 1, 1, 1) { picture.tint = .color(tint) }
        count += 1
        return Particle(
            number: count % (Self.most + 1), picture: picture,
            size: CGSize(
                width: CGFloat(image.width) / cell.contentsScale, height: CGFloat(image.height) / cell.contentsScale),
            born: born, life: Double(about(CGFloat(cell.lifetime), CGFloat(cell.lifetimeRange)) * CGFloat(lifetime)),
            start: place(), velocity: CGPoint(x: cos(way) * speed, y: sin(way) * speed),
            acceleration: CGPoint(x: cell.xAcceleration, y: cell.yAcceleration),
            scale: about(cell.scale, cell.scaleRange) * CGFloat(scale), growth: cell.scaleSpeed,
            spin: about(cell.spin, cell.spinRange) * CGFloat(spin),
            alpha: color.a + Double(cell.alphaRange) * .random(in: -0.5...0.5), fading: Double(cell.alphaSpeed))
    }
    private func place() -> CGPoint {
        let (w, h) = (emitterSize.width, emitterSize.height)
        var (x, y): (CGFloat, CGFloat) = (0, 0)
        switch emitterShape {
        case .line: x = w * .random(in: -0.5...0.5)
        case .rectangle, .cuboid: (x, y) = (w * .random(in: -0.5...0.5), h * .random(in: -0.5...0.5))
        case .circle, .sphere:
            let angle = CGFloat.random(in: 0..<(2 * .pi))
            let radius = w * (emitterMode == .outline ? 1 : CGFloat.random(in: 0...1).squareRoot())
            (x, y) = (cos(angle) * radius, sin(angle) * radius)
        default: break
        }
        return CGPoint(x: emitterPosition.x + x, y: emitterPosition.y + y)
    }
}
