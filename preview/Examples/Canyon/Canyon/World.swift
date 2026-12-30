import MetalKit
import SwiftUI
import simd

/// One use of a model, as Shaders.metal reads it.
struct Thing {
    var model: simd_float4x4
    var color = SIMD4<Float>.one
    var glow = Float(0), gloss = Float(0), trim = Float(0), light = Float(1)
}

struct Surroundings {
    var camera: simd_float4x4
    var eye: SIMD3<Float>, sun: SIMD3<Float>, screen: SIMD4<Float>
    var time: Float, hurt: Float, sight: Float, spare = Float(0)
}

extension simd_float4x4 {
    static func move(_ v: SIMD3<Float>) -> Self {
        var m = matrix_identity_float4x4
        m.columns.3 = SIMD4(v, 1)
        return m
    }
    static func scale(_ v: SIMD3<Float>) -> Self { Self(diagonal: SIMD4(v, 1)) }
    /// Turns the first axis towards the second.
    static func turn(_ angle: Float, from a: Int, to b: Int) -> Self {
        var m = matrix_identity_float4x4
        m[a][a] = cos(angle)
        m[a][b] = sin(angle)
        m[b][a] = -sin(angle)
        m[b][b] = cos(angle)
        return m
    }
}
extension Vector {
    var simd: SIMD3<Float> { SIMD3(Float(x), Float(y), Float(z)) }
}

/// Shows the game's world and moves it on with every frame.
struct WorldView: UIViewRepresentable {
    @ObservedObject var game: Game

    func makeCoordinator() -> World { World(game) }
    func makeUIView(context: Context) -> MTKView {
        let view = MTKView(frame: .zero, device: context.coordinator.device)
        view.depthStencilPixelFormat = .depth32Float
        view.sampleCount = World.samples
        view.preferredFramesPerSecond = 120
        view.delegate = context.coordinator
        return view
    }
    func updateUIView(_ view: MTKView, context: Context) {
        view.isPaused = game.isStill
        view.enableSetNeedsDisplay = game.isStill
        if game.isStill { view.setNeedsDisplay() }
    }
}

/// Draws the world with Metal.
@MainActor final class World: NSObject, MTKViewDelegate {
    static let samples = 4
    let game: Game, device: MTLDevice
    private let queue: MTLCommandQueue
    private let solid, rock, ground, flame, sky: MTLRenderPipelineState
    private let always, nearest, behind: MTLDepthStencilState
    private let models: [Shape: (buffer: MTLBuffer, count: Int)]
    /// The graphics processor may still read what the last frames used, so three take turns.
    private var buffers: [MTLBuffer?] = [nil, nil, nil], turn = 0

    enum Shape: CaseIterable { case box, rock, gem, ship, flame }
    private struct Batch {
        var shape: Shape, pipeline: MTLRenderPipelineState, depth: MTLDepthStencilState, things: [Thing]
    }

    init(_ game: Game) {
        guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue(),
            let library = device.makeDefaultLibrary()
        else { fatalError("Metal is not available") }
        (self.game, self.device, self.queue) = (game, device, queue)

        func pipeline(_ vertex: String, _ fragment: String, adds: Bool = false) -> MTLRenderPipelineState {
            let d = MTLRenderPipelineDescriptor()
            d.vertexFunction = library.makeFunction(name: vertex)
            d.fragmentFunction = library.makeFunction(name: fragment)
            d.rasterSampleCount = Self.samples
            d.depthAttachmentPixelFormat = .depth32Float
            let color = d.colorAttachments[0]!
            color.pixelFormat = .bgra8Unorm
            color.isBlendingEnabled = true
            color.sourceRGBBlendFactor = .one
            color.destinationRGBBlendFactor = adds ? .one : .oneMinusSourceAlpha
            color.sourceAlphaBlendFactor = .one
            color.destinationAlphaBlendFactor = adds ? .one : .oneMinusSourceAlpha
            do { return try device.makeRenderPipelineState(descriptor: d) } catch { fatalError("\(error)") }
        }
        solid = pipeline("thing", "solid")
        rock = pipeline("thing", "rock")
        ground = pipeline("thing", "ground")
        flame = pipeline("thing", "flame", adds: true)
        sky = pipeline("skyCorner", "sky")

        func depth(_ compare: MTLCompareFunction, writes: Bool) -> MTLDepthStencilState {
            let d = MTLDepthStencilDescriptor()
            d.depthCompareFunction = compare
            d.isDepthWriteEnabled = writes
            return device.makeDepthStencilState(descriptor: d)!
        }
        always = depth(.always, writes: false)
        nearest = depth(.less, writes: true)
        behind = depth(.less, writes: false)

        var models: [Shape: (MTLBuffer, Int)] = [:]
        for (shape, model) in [
            (Shape.box, Model.box), (.rock, .rock), (.gem, .gem), (.ship, .ship), (.flame, .flame),
        ] {
            let length = model.corners.count * MemoryLayout<Corner>.stride
            models[shape] = (device.makeBuffer(bytes: model.corners, length: length)!, model.corners.count)
        }
        self.models = models
    }

    func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {}

    func draw(in view: MTKView) {
        game.advance(to: Date())
        guard let pass = view.currentRenderPassDescriptor, let drawable = view.currentDrawable,
            let commands = queue.makeCommandBuffer(), let encoder = commands.makeRenderCommandEncoder(descriptor: pass)
        else { return }
        var scene = scene(view.drawableSize)
        encoder.setVertexBytes(&scene, length: MemoryLayout<Surroundings>.stride, index: 2)
        encoder.setFragmentBytes(&scene, length: MemoryLayout<Surroundings>.stride, index: 2)
        encoder.setRenderPipelineState(sky)
        encoder.setDepthStencilState(always)
        encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)

        let batches = batches().filter { !$0.things.isEmpty }
        // Every batch starts at a multiple of 256 bytes.
        let stride = MemoryLayout<Thing>.stride
        let sizes = batches.map { ($0.things.count * stride + 255) / 256 * 256 }
        let buffer = buffer(sizes.reduce(0, +))
        var offset = 0
        for (batch, size) in zip(batches, sizes) {
            batch.things.withUnsafeBytes {
                (buffer.contents() + offset).copyMemory(from: $0.baseAddress!, byteCount: $0.count)
            }
            let model = models[batch.shape]!
            encoder.setRenderPipelineState(batch.pipeline)
            encoder.setDepthStencilState(batch.depth)
            encoder.setVertexBuffer(model.buffer, offset: 0, index: 0)
            encoder.setVertexBuffer(buffer, offset: offset, index: 1)
            encoder.drawPrimitives(
                type: .triangle, vertexStart: 0, vertexCount: model.count, instanceCount: batch.things.count)
            offset += size
        }
        encoder.endEncoding()
        commands.present(drawable)
        commands.commit()
    }

    private func buffer(_ size: Int) -> MTLBuffer {
        turn = (turn + 1) % buffers.count
        if let old = buffers[turn], old.length >= size { return old }
        let new = device.makeBuffer(length: max(1 << 15, size * 2))!
        buffers[turn] = new
        return new
    }

    // MARK: The camera

    private static let sun = normalize(SIMD3<Float>(0.24, 0.46, 1))

    private func scene(_ size: CGSize) -> Surroundings {
        let ship = game.ship
        // It shakes for a moment after a hit.
        let shake = max(0, game.hurt - 1.1) * 0.9
        let eye = Vector(
            x: ship.x * 0.78 + sin(game.time * 71) * shake, y: 2.1 + ship.y * 0.68 + sin(game.time * 93) * shake,
            z: ship.z - 6.5
        ).simd
        let zoom = min(size.width, size.height * 0.6) * 0.86
        let (across, up) = (Float(2 * zoom / size.width), Float(2 * zoom / size.height))
        // The horizon is a bit above the middle.
        let horizon = Float(0.16)
        let (near, far) = (Float(0.3), Float(600))
        let lens = simd_float4x4(
            SIMD4(across, 0, 0, 0), SIMD4(0, up, 0, 0), SIMD4(0, horizon, far / (far - near), 1),
            SIMD4(0, 0, -near * far / (far - near), 0))
        // It leans into turns.
        let roll = Float(max(-0.12, min(0.12, game.drift.x * 0.008)))
        return Surroundings(
            camera: lens * .turn(roll, from: 0, to: 1) * .move(-eye), eye: eye, sun: Self.sun,
            screen: SIMD4(1 / across, 1 / up, horizon, -roll), time: Float(game.time),
            hurt: Float(max(0, game.hurt - 0.9)), sight: Float(Game.sight))
    }

    // MARK: What there is

    /// Presses a thing flat on the ground, away from the sun.
    private static let shadow: simd_float4x4 = {
        var m = matrix_identity_float4x4
        m.columns.1 = SIMD4(-sun.x / sun.y, 0, -sun.z / sun.y, 0)
        return m
    }()

    private func batches() -> [Batch] {
        var (stones, fading, rocks, gems, ships, sparks): ([Thing], [Thing], [Thing], [Thing], [Thing], [Thing]) =
            ([], [], [], [], [], [])
        for block in game.blocks {
            let b = block.moved(at: game.time)
            let size = (b.high - b.low).simd
            var thing = Thing(model: .move((b.low.simd + b.high.simd) / 2) * .scale(size))
            if b.isScenery {
                // Every rock looks different when turned.
                let quarter = Float(Int(b.low.z * 7) % 4) * .pi / 2
                thing.model =
                    .move((b.low.simd + b.high.simd) / 2) * .scale(size * SIMD3(1.15, 1, 1.15))
                    * .turn(quarter, from: 0, to: 2)
                rocks.append(thing)
                continue
            }
            thing.color = SIMD4(0.36, 0.28, 0.6, 1)
            thing.gloss = 0.35
            thing.trim = min(0.5, 0.22 / size.y)
            // What passes the ship must not hide it.
            let ahead = b.high.z - game.ship.z
            thing.color.w = Float(max(0, min(1, (ahead + 5) / 6)))
            if thing.color.w < 1 { fading.append(thing) } else { stones.append(thing) }
        }
        for gem in game.jewels {
            var thing = Thing(
                model: .move(gem.place.simd + SIMD3(0, Float(sin(game.time * 3 + gem.place.z)) * 0.08, 0))
                    * .turn(Float(game.time * 2.4 + gem.place.z), from: 0, to: 2))
            thing.color = SIMD4(0.1, 0.9, 0.82, 1)
            (thing.glow, thing.gloss) = (0.45, 1.6)
            gems.append(thing)
        }
        for spark in game.sparks {
            let size = Float(min(1, spark.life * 2)) * 0.11
            var thing = Thing(model: .move(spark.place.simd) * .scale(SIMD3(repeating: size)))
            thing.color = spark.isGem ? SIMD4(0.3, 1, 0.9, 0.9) : SIMD4(1, 0.6, 0.2, 0.9)
            sparks.append(thing)
        }
        var flames: [Thing] = []
        // It blinks while nothing can hit it.
        let blinks = game.hurt > 0 && Int(game.time * 14) % 2 == 0
        if game.shields > 0 {
            let (drift, time) = (game.drift, game.time)
            let roll = Float(max(-0.9, min(0.9, -drift.x * 0.075)))
            let pitch = Float(max(-0.5, min(0.5, drift.y * 0.05)))
            let place = game.ship.simd + SIMD3(0, Float(sin(time * 2.6)) * 0.05, 0)
            var ship = Thing(model: .move(place) * .turn(roll, from: 0, to: 1) * .turn(pitch, from: 2, to: 1))
            ship.gloss = 1
            ships.append(ship)
            let long = Float(0.8 + 0.25 * sin(time * 43) + (game.speed - 24) * 0.03)
            if !blinks {
                flames = [-0.44, 0.44].map {
                    Thing(model: ship.model * .move(SIMD3($0, 0.02, -1.28)) * .scale(SIMD3(1, 1, long)))
                }
            }
        }

        func shadows(_ things: [Thing], _ press: simd_float4x4, light: Float = 0) -> [Thing] {
            things.map {
                var flat = $0
                flat.model = press * $0.model
                flat.light = light
                return flat
            }
        }
        let floor = Thing(model: .move(SIMD3(0, 0, Float(game.ship.z) + 200)) * .scale(SIMD3(900, 0, 500)))
        return [
            // The ground is behind everything, so it needs no depth. Shadows are the same ground with less light.
            Batch(shape: .box, pipeline: ground, depth: always, things: [floor]),
            Batch(shape: .rock, pipeline: ground, depth: always, things: shadows(rocks, Self.shadow)),
            Batch(shape: .box, pipeline: ground, depth: always, things: shadows(stones, Self.shadow)),
            Batch(shape: .gem, pipeline: ground, depth: always, things: shadows(gems, Self.shadow)),
            // The ship's is right below it, which shows how high it flies.
            Batch(
                shape: .ship, pipeline: ground, depth: always,
                things: shadows(ships, .scale(SIMD3(1, 0, 1)), light: -0.2)),
            Batch(shape: .rock, pipeline: rock, depth: nearest, things: rocks),
            Batch(shape: .box, pipeline: solid, depth: nearest, things: stones),
            Batch(shape: .gem, pipeline: solid, depth: nearest, things: gems),
            Batch(shape: .ship, pipeline: solid, depth: nearest, things: blinks ? [] : ships),
            Batch(shape: .flame, pipeline: flame, depth: behind, things: flames),
            Batch(shape: .box, pipeline: flame, depth: behind, things: sparks),
            Batch(shape: .box, pipeline: solid, depth: behind, things: fading),
        ]
    }
}
