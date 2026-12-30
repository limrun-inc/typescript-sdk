import simd

/// One corner of a triangle, as Shaders.metal reads it.
struct Corner {
    var place: SIMD3<Float>, normal: SIMD3<Float>, color: SIMD4<Float>
}

/// Collects triangles with flat faces.
struct Model {
    private(set) var corners: [Corner] = []

    /// A face with three or more corners.
    mutating func face(_ points: [SIMD3<Float>], _ color: SIMD3<Float>, opacity: Float = 1) {
        for i in 1..<(points.count - 1) {
            let (a, b, c) = (points[0], points[i], points[i + 1])
            let across = cross(b - a, c - a)
            // Where two corners meet there is no face.
            guard length(across) > 0.000001 else { continue }
            for p in [a, b, c] {
                corners.append(Corner(place: p, normal: normalize(across), color: SIMD4(color, opacity)))
            }
        }
    }
    /// Skin between rings of points that follow each other.
    mutating func skin(_ rings: [[SIMD3<Float>]], _ color: (Int, Int) -> SIMD3<Float>) {
        for (i, (a, b)) in zip(rings, rings.dropFirst()).enumerated() {
            for k in a.indices {
                let next = (k + 1) % a.count
                face([a[k], a[next], b[next], b[k]], color(i, k))
            }
        }
    }

    /// A cube around the middle, with sides of 1.
    static let box: Model = {
        var m = Model()
        for axis in 0..<3 {
            for side in [Float(-0.5), 0.5] {
                m.face(
                    [(-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)].map { (u: Float, v: Float) in
                        var p = SIMD3<Float>()
                        p[axis] = side
                        p[(axis + 1) % 3] = u
                        p[(axis + 2) % 3] = v
                        return p
                    }, .one)
            }
        }
        return m
    }()

    /// A rough block that gets narrower to the top, for the canyon walls.
    static let rock: Model = {
        var (m, dice) = (Model(), Dice(state: 11))
        func roll(_ range: ClosedRange<Double>) -> Float { Float(dice.roll(range)) }
        let around = 9
        let sides = (0..<around).map { _ in roll(0.86...1.1) }
        var rings: [[SIMD3<Float>]] = []
        for (height, wide) in [
            (-0.5, 0.62), (-0.32, 0.55), (-0.3, 0.6), (0.1, 0.5), (0.13, 0.54), (0.44, 0.46), (0.5, 0.4),
        ] {
            rings.append(
                (0..<around).map { k in
                    let angle = Float(k) / Float(around) * 2 * .pi
                    let r = Float(wide) * sides[k] * roll(0.95...1.05)
                    // Between a circle and a square.
                    let (x, z) = (cos(angle), sin(angle))
                    let square = 1 / max(abs(x), abs(z))
                    let reach = r * (0.55 + 0.45 * square)
                    return SIMD3(x * reach, Float(height), z * reach)
                })
        }
        m.skin(rings) { _, _ in .one }
        m.face(rings[rings.count - 1], .one)
        return m
    }()

    static let gem: Model = {
        var m = Model()
        let ring = (0..<6).map { k in
            let a = Float(k) / 6 * 2 * .pi
            return SIMD3<Float>(cos(a) * 0.42, 0.1, sin(a) * 0.42)
        }
        for k in 0..<6 {
            let light: SIMD3<Float> = k % 2 == 0 ? .one : SIMD3(repeating: 0.82)
            m.face([ring[k], ring[(k + 1) % 6], SIMD3(0, 0.5, 0)], light)
            m.face([ring[k], ring[(k + 1) % 6], SIMD3(0, -0.66, 0)], light * 0.8)
        }
        return m
    }()

    /// The ship: its nose points ahead, and it is about 2.7 wide.
    static let ship: Model = {
        var m = Model()
        let white = SIMD3<Float>(0.95, 0.93, 0.9)
        let red = SIMD3<Float>(0.92, 0.2, 0.16)
        let dark = SIMD3<Float>(0.16, 0.15, 0.22)
        func ring(_ z: Float, _ wide: Float, _ high: Float, up: Float = 0) -> [SIMD3<Float>] {
            (0..<10).map { k in
                let a = Float(k) / 10 * 2 * .pi
                return SIMD3(cos(a) * wide, sin(a) * high + up, z)
            }
        }
        let body = [
            ring(2.0, 0.01, 0.01), ring(1.7, 0.1, 0.07), ring(0.9, 0.24, 0.17), ring(0.1, 0.34, 0.25, up: 0.02),
            ring(-0.7, 0.36, 0.25, up: 0.03), ring(-1.1, 0.27, 0.19, up: 0.03),
        ]
        m.skin(body) { i, _ in i == 1 ? red : i == 4 ? dark : white }
        m.face(body[5], dark)
        // The cockpit.
        let glass = [
            ring(1.0, 0.03, 0.02, up: 0.17), ring(0.65, 0.15, 0.14, up: 0.2), ring(0.1, 0.17, 0.17, up: 0.25),
            ring(-0.4, 0.05, 0.04, up: 0.27),
        ]
        m.skin(glass) { _, k in k < 5 ? SIMD3(0.12, 0.3, 0.46) : dark }
        for s in [Float(-1), 1] {
            /// A flat plate with some thickness.
            func plate(_ outline: [SIMD3<Float>], _ thick: SIMD3<Float>, _ color: SIMD3<Float>) {
                let (top, low) = (outline.map { $0 + thick }, outline.map { $0 - thick })
                m.face(top, color)
                m.face(low, color * 0.8)
                m.skin([top, low]) { _, _ in color * 0.9 }
            }
            plate(
                [
                    SIMD3(0.28 * s, 0, 0.65), SIMD3(1.35 * s, -0.12, -0.75), SIMD3(1.35 * s, -0.12, -1.15),
                    SIMD3(0.28 * s, 0, -0.8),
                ],
                SIMD3(0, 0.035, 0), red)
            // A white stripe across the wing.
            plate(
                [
                    SIMD3(0.75 * s, -0.045, 0.06), SIMD3(0.95 * s, -0.07, -0.2), SIMD3(0.95 * s, -0.07, -1.0),
                    SIMD3(0.75 * s, -0.045, -0.95),
                ],
                SIMD3(0, 0.04, 0), white)
            plate(
                [
                    SIMD3(1.35 * s, -0.1, -0.55), SIMD3(1.5 * s, 0.42, -1.2), SIMD3(1.5 * s, 0.42, -1.4),
                    SIMD3(1.35 * s, -0.1, -1.2),
                ],
                SIMD3(0.025, 0, 0), white)
            // The engines.
            let engine = [
                ring(-0.3, 0.08, 0.08), ring(-0.5, 0.14, 0.14), ring(-1.2, 0.15, 0.15), ring(-1.3, 0.11, 0.11),
            ]
            .map { $0.map { $0 + SIMD3(0.44 * s, 0.02, 0) } }
            m.skin(engine) { i, _ in i == 1 ? white : dark }
            m.face(engine[3], SIMD3(1.4, 0.8, 0.4))
        }
        return m
    }()

    /// Fire that starts at the middle and fades to the back, 1 long.
    static let flame: Model = {
        var m = Model()
        for (wide, color) in [(Float(0.13), SIMD3<Float>(1, 0.42, 0.12)), (0.07, SIMD3(1, 0.85, 0.55))] {
            for k in 0..<8 {
                let (a, b) = (Float(k) / 8 * 2 * .pi, Float(k + 1) / 8 * 2 * .pi)
                let points = [
                    SIMD3(cos(a) * wide, sin(a) * wide, 0), SIMD3(cos(b) * wide, sin(b) * wide, 0),
                    SIMD3<Float>(0, 0, -1),
                ]
                for (i, p) in points.enumerated() {
                    m.corners.append(Corner(place: p, normal: SIMD3(0, 1, 0), color: SIMD4(color, i == 2 ? 0 : 0.55)))
                }
            }
        }
        return m
    }()
}
