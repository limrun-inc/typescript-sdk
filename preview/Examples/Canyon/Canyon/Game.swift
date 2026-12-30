import SwiftUI

/// A point or a direction: right, up and ahead.
struct Vector {
    var x = 0.0, y = 0.0, z = 0.0
    static func + (a: Vector, b: Vector) -> Vector { Vector(x: a.x + b.x, y: a.y + b.y, z: a.z + b.z) }
    static func - (a: Vector, b: Vector) -> Vector { Vector(x: a.x - b.x, y: a.y - b.y, z: a.z - b.z) }
    static func * (a: Vector, k: Double) -> Vector { Vector(x: a.x * k, y: a.y * k, z: a.z * k) }
}

struct Block {
    var low: Vector, high: Vector
    /// How far it swings to both sides, and where it is in its swing.
    var swing = 0.0, phase = 0.0
    /// Only there to look at, beside the way.
    var isScenery = false

    func moved(at time: Double) -> Block {
        guard swing > 0 else { return self }
        var b = self
        let x = sin(time * 1.7 + phase) * swing
        b.low.x += x
        b.high.x += x
        return b
    }
}

struct Gem { var place: Vector }

struct Spark {
    var place: Vector, speed: Vector, life: Double, isGem: Bool
}

/// Numbers that are the same every time for the same seed.
struct Dice {
    var state: UInt64
    mutating func roll(_ range: ClosedRange<Double>) -> Double {
        state &+= 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        z ^= z >> 31
        return range.lowerBound + Double(z >> 11) * 0x1p-53 * (range.upperBound - range.lowerBound)
    }
}

/// The world and its rules. It knows nothing about drawing.
@MainActor final class Game: ObservableObject {
    enum Phase { case ready, playing, paused, over }
    static let lives = 3, sight = 150.0
    static let width = 5.6, floor = 0.7, ceiling = 6.6

    @Published private(set) var phase = Phase.ready
    /// Whether nothing moves, so no frames are needed.
    @Published private(set) var isStill = true
    @Published private(set) var score = 0
    @Published private(set) var shields = Game.lives
    /// In km/h, in steps.
    @Published private(set) var pace = 0

    private(set) var ship = Vector(x: 0, y: 2.6), drift = Vector(), speed = 24.0, time = 0.0
    private(set) var blocks: [Block] = [], jewels: [Gem] = [], sparks: [Spark] = []
    private(set) var gems = 0
    /// Counts down after a hit. Until then nothing else can hit.
    private(set) var hurt = 0.0

    private var dice = Dice(state: 7), nextRow = 45.0, nextRock = -10.0
    private var target = Vector(x: 0, y: 2.6), grip: Vector?, last: Date?, ended = 0.0

    init() { fill() }

    func start() {
        dice = Dice(state: UInt64.random(in: 0...UInt64.max))
        (ship, target, drift) = (Vector(x: 0, y: 2.6), Vector(x: 0, y: 2.6), Vector())
        (blocks, jewels, sparks) = ([], [], [])
        (speed, time, gems, shields, hurt, ended) = (24, 0, 0, Self.lives, 0, 0)
        (nextRow, nextRock, grip, last) = (60, -10, nil, nil)
        fill()
        count()
        phase = .playing
        isStill = false
    }
    func pause() {
        phase = phase == .paused ? .playing : .paused
        isStill = phase == .paused
        last = nil
    }

    // MARK: Flying

    func steer(by distance: CGSize) {
        guard phase == .playing else { return }
        let from = grip ?? target
        grip = from
        target.x = min(Self.width, max(-Self.width, from.x + distance.width * 0.034))
        target.y = min(Self.ceiling, max(Self.floor, from.y - distance.height * 0.03))
    }
    func letGo() { grip = nil }

    func advance(to date: Date) {
        defer { last = date }
        guard !isStill, let last else { return }
        // After a pause of the page, go on from where it was.
        var left = min(0.1, date.timeIntervalSince(last))
        while left > 0 {
            step(min(left, 1 / 60))
            left -= 1 / 60
        }
    }

    private func step(_ dt: Double) {
        time += dt
        hurt = max(0, hurt - dt)
        for i in sparks.indices {
            sparks[i].place = sparks[i].place + sparks[i].speed * dt
            sparks[i].speed.y -= 9 * dt
            sparks[i].life -= dt
        }
        sparks.removeAll { $0.life <= 0 }
        if phase == .over {
            ended += dt
            if ended > 1.6 { isStill = true }
            return
        }
        speed = min(62, speed + dt * 0.55)
        let follow = 1 - exp(-11 * dt)
        let old = ship
        ship.x += (target.x - ship.x) * follow
        ship.y += (target.y - ship.y) * follow
        ship.z += speed * dt * (hurt > 0.8 ? 0.5 : 1)
        let turn = 1 - exp(-9 * dt)
        drift.x += ((ship.x - old.x) / dt - drift.x) * turn
        drift.y += ((ship.y - old.y) / dt - drift.y) * turn
        meet()
        fill()
        count()
    }
    /// Tells the views, but only about what they show differently.
    private func count() {
        let new = (score: Int(ship.z / 5) + gems * 25, pace: Int(speed * 4) / 2 * 2)
        if new.score != score { score = new.score }
        if new.pace != pace { pace = new.pace }
    }

    private func meet() {
        jewels.removeAll { gem in
            let d = gem.place - ship
            guard abs(d.x) < 1.35, abs(d.y) < 1.15, abs(d.z) < 1.4 else { return false }
            gems += 1
            burst(at: gem.place, count: 10, isGem: true)
            return true
        }
        guard hurt == 0 else { return }
        for block in blocks where !block.isScenery {
            let b = block.moved(at: time)
            guard ship.z + 1.2 > b.low.z, ship.z - 0.8 < b.high.z, ship.x + 0.75 > b.low.x, ship.x - 0.75 < b.high.x,
                ship.y + 0.25 > b.low.y, ship.y - 0.2 < b.high.y
            else { continue }
            shields -= 1
            hurt = 1.5
            burst(at: ship, count: shields == 0 ? 60 : 24, isGem: false)
            if shields == 0 { phase = .over }
            return
        }
    }
    private func burst(at place: Vector, count: Int, isGem: Bool) {
        for _ in 0..<count {
            let speed = Vector(x: dice.roll(-7...7), y: dice.roll(-2...8), z: self.speed * 0.8 + dice.roll(-6...10))
            sparks.append(Spark(place: place, speed: speed, life: dice.roll(0.4...1.1), isGem: isGem))
        }
    }

    // MARK: The way ahead

    private func fill() {
        blocks.removeAll { $0.high.z < ship.z - 8 }
        jewels.removeAll { $0.place.z < ship.z - 8 }
        while nextRow < ship.z + Self.sight {
            addRow(at: nextRow)
            nextRow += max(20, speed * 0.95)
        }
        while nextRock < ship.z + Self.sight {
            for side in [-1.0, 1.0] {
                let (near, wide) = (dice.roll(8.5...11), dice.roll(3...7))
                let x = side > 0 ? near : -near - wide
                blocks.append(
                    Block(
                        low: Vector(x: x, y: 0, z: nextRock + dice.roll(0...4)),
                        high: Vector(x: x + wide, y: dice.roll(3...15), z: nextRock + dice.roll(8...12)),
                        isScenery: true))
            }
            nextRock += 15
        }
    }

    private func addRow(at z: Double) {
        func box(_ x: ClosedRange<Double>, _ y: ClosedRange<Double>, deep: Double = 2) -> Block {
            Block(
                low: Vector(x: x.lowerBound, y: y.lowerBound, z: z),
                high: Vector(x: x.upperBound, y: y.upperBound, z: z + deep))
        }
        /// Where it is safe to pass.
        var way = Vector(x: 0, y: 3, z: z + 1)
        switch dice.roll(0...10) {
        case ..<4:
            // Monoliths, with at least two of five lanes free.
            let free = Int(dice.roll(0...4.99))
            way = Vector(x: Double(free - 2) * 2.6, y: dice.roll(1.4...4.5), z: z + 1)
            for lane in 0..<5 where lane != free && dice.roll(0...1) < 0.65 {
                let x = Double(lane - 2) * 2.6
                blocks.append(box((x - 0.95)...(x + 0.95), 0...dice.roll(4...9)))
            }
        case ..<6:
            // A bar to fly over or under.
            let y = dice.roll(2.2...4.6)
            way.y = y > 3.4 ? y / 2 - 0.2 : y + 2.6
            way.x = dice.roll(-3...3)
            blocks.append(box(-7.5...7.5, y...(y + 1.3), deep: 1.4))
        case ..<8.4:
            // A wall with a window.
            way = Vector(x: dice.roll(-3.6...3.6), y: dice.roll(2.2...5), z: z + 1)
            let (x, y) = (way.x, way.y)
            blocks.append(box(-7.5...(x - 1.9), 0...8.5, deep: 1.2))
            blocks.append(box((x + 1.9)...7.5, 0...8.5, deep: 1.2))
            blocks.append(box((x - 1.9)...(x + 1.9), 0...(y - 1.6), deep: 1.2))
            blocks.append(box((x - 1.9)...(x + 1.9), (y + 1.6)...8.5, deep: 1.2))
        default:
            // Two that swing from side to side.
            for (y, phase) in [(0.0, 0.0), (3.7, Double.pi)] {
                var block = box(-1.7...1.7, y...(y + 2.9))
                (block.swing, block.phase) = (3.8, phase + dice.roll(0...1))
                blocks.append(block)
            }
            way.x = dice.roll(-4...4)
        }
        for i in 0..<3 {
            jewels.append(Gem(place: Vector(x: way.x, y: way.y, z: z + 1 + Double(i - 1) * 3.4)))
        }
    }
}
