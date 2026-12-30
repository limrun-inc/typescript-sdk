import Foundation
import Graphics

/// Draws a layer tree with the graphics processor.
@MainActor package final class Renderer {
    package static let shared = Renderer()

    /// Pixels per point, and the size of the screen in points.
    package var scale = 1.0 { didSet { if scale != oldValue { restart() } } }
    package var size = CGSize.zero { didSet { if size != oldValue { restart() } } }

    struct Pipeline: Equatable {
        let rawValue: Int
        static let paint = Self(rawValue: 1), effect = Self(rawValue: 2), replace = Self(rawValue: 3)
        static let material = Self(rawValue: 4)
    }
    /// The pipelines of the app's own effects.
    private var shaders: [String: Pipeline] = [:]
    private static let screen = 1

    private var commands = CommandList()
    private var data: [SIMD4<Float>] = []
    private var atlas = Atlas()
    private var isStarted = false
    private var free: [Int: [Int]] = [:]
    private var sizes: [Int: (Int, Int)] = [:]
    private var images: [String: (id: Int, width: Int, height: Int)] = [:]
    /// True while nothing moves.
    private var isSettled = true

    /// A texture being drawn to.
    final class Surface {
        let texture: Int, origin: CGPoint, size: CGSize
        var draws: [(Pipeline, first: Int, second: Int, start: Int, count: Int)] = []
        var isClear = true
        /// Textures to give back once what uses them is drawn.
        var used: [Int] = []
        /// Copies of what is here so far, and what has been drawn since.
        var copy: Int?, blurred: [Int: (Int, Double)] = [:], since: [CGRect] = []
        init(_ texture: Int, _ origin: CGPoint, _ size: CGSize) {
            self.texture = texture
            self.origin = origin
            self.size = size
        }
        var area: CGRect { CGRect(origin: origin, size: size) }
    }

    /// Where a layer is drawn: everything in pixels of the screen.
    private struct Place {
        var matrix: Matrix, clip = 0, bounds: CGRect, opacity = 1.0
        /// Whether the layer stands where it stood in the last frame. Its text then sits exactly on pixels, even
        /// while other layers move.
        var isStill = true
    }

    /// Forgets what the page has, so that the next frame sends it again.
    package func restart() {
        atlas.clear()
        for id in sizes.keys { commands.begin(.dropTexture, id) }
        for image in images.values { commands.begin(.dropTexture, image.id) }
        images = [:]
        free = [:]
        sizes = [:]
        isStarted = false
        shaders = [:]
        LayerClock.needsDisplay = true
    }

    /// Drops the textures of pictures that the app let go of.
    private func forgetPictures() {
        for number in Picture.gone {
            if let image = images.removeValue(forKey: Picture.address(number)) {
                commands.begin(.dropTexture, image.id)
            }
        }
        Picture.gone = []
    }

    private func start() {
        isStarted = true
        commands.begin(.texture, Self.screen, pixels.0, pixels.1)
        commands.begin(.texture, Atlas.texture, Atlas.side, Atlas.side)
        for (pipeline, shader) in [
            (Pipeline.paint, paintShader), (.effect, effectShader), (.replace, effectShader),
            (.material, materialShader),
        ] {
            commands.begin(.pipeline, pipeline.rawValue, pipeline == .replace ? 1 : 0)
            commands.add(shader)
        }
    }
    private var pixels: (Int, Int) {
        (max(1, Int((size.width * scale).rounded())), max(1, Int((size.height * scale).rounded())))
    }

    /// Draws one frame. Returns whether the next one differs.
    package func render(_ root: Layer) -> Motion {
        let moves = root.tick()
        guard moves == .moves || LayerClock.needsDisplay || !isSettled else { return moves }
        LayerClock.needsDisplay = false
        isSettled = moves != .moves
        for _ in 0..<2 {
            if !isStarted { start() }
            forgetPictures()
            data = [.zero]
            items.removeAll(keepingCapacity: true)
            var frame = CommandList()
            swap(&frame, &commands)
            let screen = Surface(Self.screen, .zero, CGSize(width: pixels.0, height: pixels.1))
            draw(root, Place(matrix: .scale(scale), bounds: screen.area), on: screen)
            close(screen)
            swap(&frame, &commands)
            // Items may only be read once all of them are known, so the data goes first.
            if atlas.isFull {
                restart()
                continue
            }
            commands.begin(.data)
            commands.add(data)
            commands.append(frame)
            break
        }
        commands.begin(.present, Self.screen)
        commands.send()
        return moves
    }

    // MARK: Textures

    /// Sizes are rounded up, so that a layer that grows keeps its texture.
    private func texture(_ size: CGSize) -> (id: Int, size: CGSize) {
        let step = 64
        let w = max(step, (Int(size.width.rounded(.up)) + step - 1) / step * step)
        let h = max(step, (Int(size.height.rounded(.up)) + step - 1) / step * step)
        let key = w << 16 | h
        if let id = free[key]?.popLast() { return (id, CGSize(width: w, height: h)) }
        let id = GraphicsNames.next()
        sizes[id] = (w, h)
        commands.begin(.texture, id, w, h)
        return (id, CGSize(width: w, height: h))
    }
    private func giveBack(_ id: Int) {
        if let (w, h) = sizes[id] { free[w << 16 | h, default: []].append(id) }
    }

    // MARK: Passes

    private func add(_ item: Item, _ pipeline: Pipeline = .paint, first: Int = 0, second: Int = 0, on s: Surface) {
        var item = item
        item.matrix = Matrix.move(-s.origin.x, -s.origin.y).after(item.matrix)
        let start = items.count
        items.append((item, s.size))
        if let last = s.draws.last, last.0 == pipeline, last.start + last.count == start,
            first == 0 || last.first == 0 || last.first == first,
            second == 0 || last.second == 0 || last.second == second
        {
            s.draws[s.draws.count - 1].count += 1
            if first != 0 { s.draws[s.draws.count - 1].first = first }
            if second != 0 { s.draws[s.draws.count - 1].second = second }
        } else {
            s.draws.append((pipeline, first, second, start, 1))
        }
        if s.copy != nil { s.since.append(item.matrix(item.rect.insetBy(dx: -item.grow, dy: -item.grow))) }
    }
    private var items: [(Item, CGSize)] = []

    /// Sends what is waiting for a surface.
    private func finish(_ s: Surface, keepsUsed: Bool = false) {
        if !s.draws.isEmpty || s.isClear {
            commands.begin(.beginPass, s.texture, s.isClear ? 1 : 0, Int(s.size.width), Int(s.size.height))
            let base = data.count
            // Items must start at a multiple of their size.
            let aligned = (base + Item.size - 1) / Item.size
            data.append(contentsOf: repeatElement(.zero, count: aligned * Item.size - base))
            let from = s.draws.first?.start ?? 0
            for d in s.draws {
                commands.begin(.draw, d.0.rawValue, d.first, d.second, aligned + d.start - from, d.count)
            }
            if let last = s.draws.last {
                for (item, size) in items[from..<(last.start + last.count)] { item.write(to: &data, target: size) }
            }
            commands.begin(.endPass)
            s.draws = []
            s.isClear = false
        }
        if keepsUsed { return }
        for id in s.used { giveBack(id) }
        s.used = []
    }

    /// Finishes a surface for good.
    private func close(_ s: Surface) {
        finish(s)
        if let copy = s.copy { giveBack(copy) }
        for (id, _) in s.blurred.values { giveBack(id) }
    }

    // MARK: Layers

    private func draw(_ layer: Layer, _ around: Place, on s: Surface) {
        let p = layer.presentation
        guard !p.isHidden, p.opacity > 0.001 else { return }
        var place = around
        place.matrix = around.matrix.after(p.matrix)
        let box = CGRect(origin: .zero, size: p.frame.size)
        let spot = Layer.Spot(matrix: place.matrix, size: box.size, textScale: p.contents.textScale)
        place.isStill = isSettled || layer.spot?.isClose(to: spot) != false
        layer.spot = spot
        if p.clip != nil, !place.matrix(box).insetBy(dx: -1, dy: -1).intersects(place.bounds) { return }

        let isLeaf = layer.shown.isEmpty
        let fades = p.opacity < 0.999 && !(isLeaf && p.shadow == nil)
        let castsPicture = p.shadow.map { $0.color.a > 0 } == true && simpleShape(p, layer) == nil
        if fades || castsPicture || !p.filters.isEmpty || p.blend != .normal || layer.mask != nil || p.isGroup {
            return drawAsPicture(layer, p, place, on: s, castsPicture: castsPicture)
        }
        place.opacity *= p.opacity
        drawSimpleShadow(p, layer, place, on: s)
        drawInside(layer, p, place, on: s)
    }

    private func drawInside(_ layer: Layer, _ p: LayerProperties, _ around: Place, on s: Surface) {
        var place = around
        let box = CGRect(origin: .zero, size: p.frame.size)
        if let clip = p.clip { push(clip, box, &place, s) }
        drawContents(p.contents, box, place, on: s)
        if p.scroll != .zero { place.matrix = place.matrix.after(.move(-p.scroll.x, -p.scroll.y)) }
        for l in layer.shown { draw(l, place, on: s) }
    }

    /// The shape of a layer whose shadow can be worked out without drawing it first.
    private func simpleShape(_ p: LayerProperties, _ layer: Layer) -> (CGRect, Silhouette, Bool)? {
        let box = CGRect(origin: .zero, size: p.frame.size)
        if case .material(let shape, _) = p.contents, case .rounded = shape {
            return (box, shape, true)
        }
        if case .fill(let shape, let fill) = p.contents, case .rounded = shape, let c = fill.solid, c.a >= 0.999,
            p.clip != nil || layer.shown.isEmpty
        {
            return (box, shape, false)
        }
        // A layer that only holds another one casts that one's shadow.
        let inside = layer.shown
        if p.contents == .none, p.clip == nil, p.scroll == .zero, inside.count == 1, inside[0].mask == nil {
            let q = inside[0].presentation
            guard q.transform == .identity, q.opacity > 0.999, q.filters.isEmpty, q.shadow == nil, q.blend == .normal,
                !q.isHidden, let (r, shape, isMaterial) = simpleShape(q, inside[0])
            else { return nil }
            return (r.offsetBy(dx: q.frame.minX, dy: q.frame.minY), shape, isMaterial)
        }
        return nil
    }

    private func push(_ shape: Silhouette, _ box: CGRect, _ place: inout Place, _ s: Surface) {
        place.bounds = place.bounds.intersection(place.matrix(box))
        guard let back = Matrix.move(-s.origin.x, -s.origin.y).after(place.matrix).inverse else {
            place.bounds = .zero
            return
        }
        let unit = Float(place.matrix.size)
        var (kind, start, count, more) = (0, 0, 0, Float(0))
        var corners = Corners(0)
        switch shape {
        case .rounded(let c, let smooth):
            corners = c
            more = smooth ? 1 : 0
        case .ellipse: kind = 1
        case .outline(let o, let evenOdd):
            kind = 2
            (start, count) = addLines(o)
            more = evenOdd ? 1 : 0
        }
        let index = data.count
        data.append(SIMD4(Float(back.a), Float(back.b), Float(back.c), Float(back.d)))
        data.append(SIMD4(Float(back.x), Float(back.y), Float(back.gx), Float(back.gy)))
        data.append(SIMD4(box))
        data.append(SIMD4(corners))
        data.append(SIMD4(Float(place.clip), Float(kind), Float(start), Float(count)))
        data.append(SIMD4(unit, more, 0, 0))
        place.clip = index
    }

    private func addLines(_ o: Outline) -> (Int, Int) {
        let start = data.count
        for contour in o.flattened() {
            for (a, b) in zip(contour.points, contour.points.dropFirst()) { data.append(SIMD4(a, b)) }
            // An open outline is filled as if it were closed.
            if let a = contour.points.last, let b = contour.points.first, a != b { data.append(SIMD4(a, b)) }
        }
        return (start, data.count - start)
    }

    // MARK: Contents

    private func item(_ kind: Item.Kind, _ rect: CGRect, _ place: Place, _ fill: Fill = .color(.black)) -> Item {
        var i = Item()
        i.kind = kind.rawValue
        i.matrix = place.matrix
        i.rect = rect
        i.clip = place.clip
        i.unit = place.matrix.size
        i.grow = CGFloat(1 / max(i.unit, 0.01))
        i.opacity = place.opacity
        apply(fill, to: &i, rect)
        return i
    }

    private func apply(_ fill: Fill, to i: inout Item, _ area: CGRect) {
        guard case .gradient(let g) = fill else {
            i.color = fill.solid ?? .clear
            return
        }
        func at(_ p: CGPoint) -> CGPoint { CGPoint(x: area.minX + p.x * area.width, y: area.minY + p.y * area.height) }
        let start = data.count
        for s in g.stops {
            data.append(SIMD4(s.color))
            data.append(SIMD4(Float(s.at), 0, 0, 0))
        }
        i.p1 = SIMD4(1, 1, Float(start), Float(g.stops.count))
        switch g.kind {
        case .linear(let a, let b):
            i.paint = 1
            i.p0 = SIMD4(at(a), at(b))
        case .radial(let c, let r0, let r1):
            i.paint = 2
            i.p0 = SIMD4(at(c), CGPoint(x: r0, y: r1))
        case .elliptical(let c, let r0, let r1):
            i.paint = 2
            i.p0 = SIMD4(at(c), CGPoint(x: r0, y: r1))
            i.p1.x = Float(area.width)
            i.p1.y = Float(area.height)
        case .angular(let c, let a, let b):
            i.paint = 3
            i.p0 = SIMD4(at(c), CGPoint(x: a, y: b))
        case .grid(let columns):
            guard columns > 1, g.stops.count >= columns * 2 else {
                i.color = g.stops.first?.color ?? .clear
                return
            }
            i.paint = 4
            i.p1.x = Float(columns)
        }
    }

    private func isVisible(_ rect: CGRect, _ place: Place) -> Bool {
        place.matrix(rect).insetBy(dx: -2, dy: -2).intersects(place.bounds)
    }

    private func drawContents(_ contents: Contents, _ box: CGRect, _ place: Place, on s: Surface) {
        switch contents {
        case .none: return
        case .fill(let shape, let fill):
            guard isVisible(box, place) || shape.isOutline else { return }
            switch shape {
            case .rounded(let corners, let smooth):
                var i = item(.rounded, box, place, fill)
                i.corners = corners
                i.isSmooth = smooth
                add(i, on: s)
            case .ellipse: add(item(.ellipse, box, place, fill), on: s)
            case .outline(let o, let evenOdd): fillOutline(o, evenOdd, fill, box, place, on: s)
            }
        case .stroke(let shape, let fill, let stroke): drawStroke(shape, fill, stroke, box, place, on: s)
        case .text(let text): drawText(text, box, place, on: s)
        case .symbol(let drawing, let fill):
            guard isVisible(box, place) else { return }
            drawSymbol(drawing, fill, box, box, place, on: s)
        case .image(let image): drawImage(image, box, place, on: s)
        case .texture(let id, let isOpaque):
            guard isVisible(box, place) else { return }
            var i = item(.image, box, place)
            i.uv = SIMD4(1, 1, 0, isOpaque ? 1 : 0)
            add(i, first: id, on: s)
        case .material(let shape, let material): drawMaterial(shape, material, box, place, on: s)
        case .drawing(let marks):
            guard isVisible(box, place) else { return }
            let unit = CGRect(x: 0, y: 0, width: 1, height: 1)
            for m in marks {
                if let stroke = m.stroke {
                    drawStroke(.outline(m.outline, evenOdd: false), m.fill, stroke, unit, place, on: s)
                } else {
                    fillOutline(m.outline, m.isEvenOdd, m.fill, unit, place, on: s)
                }
            }
        }
    }

    /// `area` is what the points of gradients are shares of.
    private func fillOutline(
        _ o: Outline, _ evenOdd: Bool, _ fill: Fill, _ area: CGRect, _ place: Place, on s: Surface
    ) {
        let (start, count) = addLines(o)
        guard count > 0 else { return }
        var i = item(.outline, bounds(start, count), place)
        apply(fill, to: &i, area)
        (i.start, i.count, i.flag) = (start, count, evenOdd ? 1 : 0)
        add(i, on: s)
    }

    private func bounds(_ start: Int, _ count: Int, stride step: Int = 1) -> CGRect {
        var (low, high) = (SIMD2<Float>(repeating: .infinity), SIMD2<Float>(repeating: -.infinity))
        for k in stride(from: start, to: start + count * step, by: step) {
            let v = data[k]
            low = pointwiseMin(low, pointwiseMin(v.lowHalf, v.highHalf))
            high = pointwiseMax(high, pointwiseMax(v.lowHalf, v.highHalf))
        }
        return CGRect(x: Double(low.x), y: Double(low.y), width: Double(high.x - low.x), height: Double(high.y - low.y))
    }

    private func drawStroke(
        _ shape: Silhouette, _ fill: Fill, _ stroke: Stroke, _ box: CGRect, _ place: Place, on s: Surface
    ) {
        guard stroke.width > 0, stroke.end > stroke.start else { return }
        let isWhole = stroke.dash.isEmpty && stroke.start <= 0 && stroke.end >= 1
        if isWhole, !shape.isOutline {
            var i = item(shape == .ellipse ? .ellipseLine : .roundedLine, box, place, fill)
            if case .rounded(let corners, let smooth) = shape {
                i.corners = corners
                i.isSmooth = smooth
            }
            i.uv = SIMD4(Float(stroke.width), stroke.isInside ? Float(stroke.width / 2) : 0, 0, 0)
            i.grow += stroke.isInside ? 0 : stroke.width / 2
            return add(i, on: s)
        }
        let inset = stroke.isInside ? stroke.width / 2 : 0
        var contours = shape.outline(in: box.insetBy(dx: inset, dy: inset)).flattened()
        contours = contours.trimmed(from: CGFloat(stroke.start), to: CGFloat(stroke.end))
        if !stroke.dash.isEmpty { contours = contours.dashed(stroke.dash, phase: stroke.phase) }
        let start = data.count
        // How far corners reach, in halves of the line's width.
        var farthest: CGFloat = 2
        let cap: Float = stroke.cap == .butt ? 0 : stroke.cap == .round ? 1 : 2
        for contour in contours {
            let p = contour.points
            let closes = isWhole && contour.isClosed
            func way(_ a: CGPoint, _ b: CGPoint) -> CGFloat { atan2(b.y - a.y, b.x - a.x) }
            func turn(_ a: CGPoint, _ b: CGPoint, _ c: CGPoint) -> CGFloat {
                (way(b, c) - way(a, b)).remainder(dividingBy: 2 * .pi)
            }
            /// How two parts meet. A curve is round, whatever its corners are.
            func join(_ a: CGPoint, _ b: CGPoint, _ c: CGPoint) -> Float {
                let turn = abs(turn(a, b, c))
                if stroke.join == .round || turn < 0.3 { return 3 }
                let reach = 1 / max(cos(turn / 2), 1e-6)
                guard stroke.join == .miter, reach <= stroke.miterLimit else { return 5 }
                farthest = max(farthest, reach)
                return 4
            }
            /// The direction of a curve at its end `a`. The first part of it is a chord, which has turned a bit already.
            func tangent(_ a: CGPoint, _ b: CGPoint, _ c: CGPoint?) -> CGFloat {
                guard let c, b != c, abs(turn(a, b, c)) < 0.3 else { return way(a, b) }
                let (first, second) = (hypot(b.x - a.x, b.y - a.y), hypot(c.x - b.x, c.y - b.y))
                return way(a, b) - turn(a, b, c) * first / (first + second)
            }
            for i in 0..<(p.count - 1) {
                let (from, to) = (p[i], p[i + 1])
                let previous = i > 0 ? p[i - 1] : closes ? p[p.count - 2] : nil
                let next = i + 2 < p.count ? p[i + 2] : closes ? p[1] : nil
                var ends = SIMD4<Float>(cap, cap, 0, 0)
                if from == to {
                    // It has no direction to go on in.
                    if previous != nil || next != nil { ends = SIMD4(1, 1, 0, 0) }
                } else {
                    (ends.x, ends.z) =
                        previous.map { (join($0, from, to), Float(way($0, from))) } ?? (
                            cap, Float(tangent(from, to, next))
                        )
                    (ends.y, ends.w) =
                        next.map { (join(from, to, $0), Float(way(to, $0))) }
                        ?? (cap, Float(tangent(to, from, previous) + .pi))
                }
                data.append(SIMD4(from, to))
                data.append(ends)
            }
        }
        let count = (data.count - start) / 2
        guard count > 0 else { return }
        var i = item(.outlineLine, bounds(start, count, stride: 2), place)
        apply(fill, to: &i, box)
        (i.start, i.count) = (start, count)
        i.uv.x = Float(stroke.width)
        i.grow += stroke.width / 2 * farthest
        add(i, on: s)
    }

    // MARK: Text

    /// The scale to draw glyphs at: exact at rest, and in steps while something grows, to reuse them.
    private func glyphScale(_ s: Double, _ place: Place) -> Double {
        if place.isStill || abs(s - scale) < 1e-6 { return s }
        return scale * exp2((log2(max(s, 0.01) / scale) * 4 - 0.01).rounded(.up) / 4)
    }

    private func drawText(_ text: TextContents, _ box: CGRect, _ place: Place, on s: Surface) {
        var place = place
        if !text.isOnPixels { place.isStill = false }
        if text.scale != 1 { place.matrix = place.matrix.after(.scale(Double(text.scale))) }
        let width = box.width / max(text.scale, 0.001)
        let rest = (box.height / max(text.scale, 0.001) - text.layout.size.height) / 2
        let area = CGRect(x: 0, y: rest, width: width, height: text.layout.size.height)
        for line in text.layout.lines {
            let left = text.layout.offset(of: line, in: width, alignment: text.alignment)
            for piece in line.pieces {
                let run = text.layout.runs[piece.run]
                let fill = run.fill ?? text.fill
                let start = CGPoint(x: left + piece.x, y: rest + line.baseline - run.raise)
                func bar(_ y: CGFloat, _ height: CGFloat, _ fill: Fill) {
                    var i = item(.rounded, CGRect(x: start.x, y: y, width: piece.width, height: height), place)
                    apply(fill, to: &i, area)
                    add(i, on: s)
                }
                if let c = run.background { bar(start.y - run.face.ascent, run.face.lineHeight, .color(c)) }
                if let symbol = run.symbol {
                    let r = symbol.ink.offsetBy(dx: start.x, dy: start.y + symbol.drop - symbol.size.height)
                    drawSymbol(symbol.drawing, fill, r, area, place, on: s)
                    continue
                }
                for (words, x) in TextMeasuring.pieces(piece.text, run.face) {
                    var face = run.face
                    face.hasEvenDigits = false
                    drawGlyphs(words, face, CGPoint(x: start.x + x, y: start.y), fill, area, place, on: s)
                }
                let thickness = max(1, run.face.size / 14)
                if run.isUnderlined { bar(start.y + run.face.size * 0.1, thickness, fill) }
                if run.isStruck { bar(start.y - run.face.size * 0.27, thickness, fill) }
            }
        }
    }

    private func drawGlyphs(
        _ text: String, _ face: FontFace, _ start: CGPoint, _ fill: Fill, _ area: CGRect, _ place: Place, on s: Surface
    ) {
        guard text.contains(where: { $0 != " " }) else { return }
        let size = face.size
        // Room for what reaches past the usual box, such as italics and accents.
        let (side, up, down) = (size * 0.2 + 1, size * 1.1, size * 0.4)
        let width = TextMeasuring.width(text, face)
        guard isVisible(CGRect(x: start.x - side, y: start.y - up, width: width + 2 * side, height: up + down), place)
        else { return }
        let real = place.matrix.size
        let k = min(glyphScale(real, place), Double(Atlas.side - 4) / Double(max(width + 2 * side, up + down)))
        let left = (Double(side) * k).rounded(.up)
        let top = (Double(up) * k).rounded(.up)
        let (w, h) = (Int((Double(width + side) * k + left).rounded(.up)), Int((Double(down) * k + top).rounded(.up)))
        guard
            let e = atlas.entry(
                .text(text, face, k), w, h,
                {
                    commands.begin(.text, $0.x, $0.y, $0.width, $0.height)
                    commands.add(k)
                    commands.add(left)
                    commands.add(top)
                    commands.add(face.request)
                    commands.add(text)
                })
        else { return }
        let rect = CGRect(
            x: Double(start.x) - left / k, y: Double(start.y) - top / k, width: Double(e.width) / k,
            height: Double(e.height) / k)
        var i = item(.glyphs, rect, place)
        apply(fill, to: &i, area)
        i.uv = e.uv
        i.flag = e.isColored ? 1 : 0
        i.grow = 0
        snap(&i, place)
        add(i, on: s)
    }

    /// Moves an item by less than a pixel so that its own pixels fall on the screen's.
    private func snap(_ i: inout Item, _ place: Place) {
        guard place.isStill, i.matrix.isPlain else { return }
        let p = i.matrix(i.rect.origin)
        i.matrix.x += Double(p.x.rounded() - p.x)
        i.matrix.y += Double(p.y.rounded() - p.y)
    }

    private func drawSymbol(
        _ drawing: SymbolDrawing, _ fill: Fill, _ box: CGRect, _ area: CGRect, _ place: Place, on s: Surface
    ) {
        let part = drawing.box
        guard box.width > 0, box.height > 0 else { return }
        let k = glyphScale(place.matrix.size, place)
        // A pixel of space on every side for soft edges.
        let (w, h) = (Double(box.width) * k, Double(box.height) * k)
        guard
            let e = atlas.entry(
                .symbol(drawing, Int((w * 8).rounded()), Int((h * 8).rounded())), Int(w.rounded(.up)) + 2,
                Int(h.rounded(.up)) + 2,
                {
                    commands.begin(.symbol, $0.x, $0.y, $0.width, $0.height)
                    commands.add(w / Double(part.width))
                    commands.add(h / Double(part.height))
                    commands.add(1 - Double(part.minX) * w / Double(part.width))
                    commands.add(1 - Double(part.minY) * h / Double(part.height))
                    commands.add(Double(drawing.thickening))
                    commands.add(drawing.name)
                })
        else { return }
        let rect = CGRect(
            x: Double(box.minX) - 1 / k, y: Double(box.minY) - 1 / k, width: Double(e.width) / k,
            height: Double(e.height) / k)
        var i = item(.glyphs, rect, place)
        apply(fill, to: &i, area)
        i.uv = e.uv
        i.grow = 0
        snap(&i, place)
        add(i, on: s)
    }

    private func drawImage(_ image: ImageContents, _ box: CGRect, _ place: Place, on s: Surface) {
        guard !image.url.isEmpty, box.width > 0, box.height > 0, isVisible(box, place) else { return }
        let shown = image.tile ?? box.size
        let k = place.matrix.size
        var (w, h) = image.isPixelated ? (0, 0) : (Int(Double(shown.width) * k), Int(Double(shown.height) * k))
        // 0 asks for all there is.
        if let p = image.picture, !p.isScalable, w >= p.width, h >= p.height { (w, h) = (0, 0) }
        var known = images[image.url]
        // The page shrinks images well but once, so ask again when one gets much larger.
        if known == nil || (known!.width > 0 && Double(w) > Double(known!.width) * 1.2) {
            let id = GraphicsNames.next()
            if let old = known { commands.begin(.dropTexture, old.id) }
            known = (id, w, h)
            images[image.url] = known
            commands.begin(.image, id, w, h)
            commands.add(image.url)
        }
        var i = item(.image, box, place, image.tint ?? .color(.black))
        i.flag = image.tint == nil ? 0 : 1
        i.uv = SIMD4(Float(box.width / shown.width), Float(box.height / shown.height), image.isPixelated ? 1 : 0, 0)
        add(i, first: known!.id, on: s)
    }

    // MARK: Shadows and pictures

    private func drawSimpleShadow(_ p: LayerProperties, _ layer: Layer, _ place: Place, on s: Surface) {
        guard let shadow = p.shadow, shadow.color.a > 0, let (box, shape, isMaterial) = simpleShape(p, layer) else {
            return
        }
        if case .material(_, .glass(let glass)) = p.contents {
            return drawShadow(shadow, of: glass, shape, box, place, on: s)
        }
        drawShadow(shadow, box, shape, isMaterial: isMaterial, place, on: s)
    }

    /// Glass gets lighter with the distance from it, whatever its size, and has one shadow for all that flows together.
    private func drawShadow(
        _ shadow: Shadow, of glass: Glass, _ shape: Silhouette, _ box: CGRect, _ place: Place, on s: Surface
    ) {
        var i = glassItem(.shadow, glass, shape, box, place)
        i.color = shadow.color
        i.grow += shadow.blur * 3 + max(abs(shadow.offset.width), abs(shadow.offset.height))
        i.p0 = SIMD4(Float(max(shadow.blur, 0.1)), Float(shadow.offset.width), Float(shadow.offset.height), 0)
        add(i, .material, on: s)
    }

    private func drawShadow(
        _ shadow: Shadow, _ box: CGRect, _ shape: Silhouette, isMaterial: Bool, _ place: Place, on s: Surface
    ) {
        guard case .rounded(let corners, let smooth) = shape else { return }
        var i = item(
            .shadow, box.offsetBy(dx: shadow.offset.width, dy: shadow.offset.height), place, .color(shadow.color))
        let limit = min(box.width, box.height) / 2
        i.corners = Corners(
            min(limit, corners.topLeft), min(limit, corners.topRight), min(limit, corners.bottomRight),
            min(limit, corners.bottomLeft))
        i.isSmooth = smooth
        i.uv = SIMD4(Float(max(shadow.blur, 0.1)), 0, Float(box.minX), Float(box.minY))
        i.flag = isMaterial ? 1 : 0
        i.grow = shadow.blur * 3 + 1
        add(i, on: s)
    }

    /// Everything a layer and its sublayers could touch, in pixels.
    private func extent(_ layer: Layer, _ matrix: Matrix, _ p: LayerProperties) -> CGRect {
        let box = CGRect(origin: .zero, size: p.frame.size)
        var r = matrix(box)
        if case .stroke(_, _, let stroke) = p.contents { r = matrix(box.insetBy(dx: -stroke.width, dy: -stroke.width)) }
        if case .fill(.outline(let o, _), _) = p.contents {
            for c in o.flattened(tolerance: 1) {
                for q in c.points { r = r.union(CGRect(origin: matrix(q), size: .zero)) }
            }
        }
        if case .text = p.contents { r = matrix(box.insetBy(dx: -6, dy: -4)) }
        if case .material(_, .glass(let g)) = p.contents { r = matrix(g.extent(box)) }
        if p.clip == nil {
            let inner = matrix.after(.move(-p.scroll.x, -p.scroll.y))
            for l in layer.shown {
                let q = l.presentation
                if q.isHidden || q.opacity < 0.001 { continue }
                r = r.union(extent(l, inner.after(q.matrix), q))
            }
        }
        let size = CGFloat(matrix.size)
        if let shadow = p.shadow {
            let reach = shadow.blur * 3 * size
            r = r.union(
                r.offsetBy(dx: shadow.offset.width * size, dy: shadow.offset.height * size).insetBy(
                    dx: -reach, dy: -reach))
        }
        for f in p.filters { r = r.insetBy(dx: -f.reach.width * size, dy: -f.reach.height * size) }
        return r
    }

    /// Draws a layer on a texture of its own and puts that where the layer is.
    private func drawAsPicture(_ layer: Layer, _ p: LayerProperties, _ place: Place, on s: Surface, castsPicture: Bool)
    {
        // Hidden parts can still cast a shadow or blur into view.
        var reach: CGFloat = 2
        let k = CGFloat(place.matrix.size)
        // Glass that fades still shows what lies behind it, so its picture starts with that.
        let startsWithBackground =
            !castsPicture && p.filters.isEmpty && p.blend == .normal && layer.mask == nil && layer.holdsMaterial
        if startsWithBackground { reach += 32 * k }
        for f in p.filters { reach += max(f.reach.width, f.reach.height) * k }
        if let shadow = p.shadow { reach += (shadow.blur * 3 + hypot(shadow.offset.width, shadow.offset.height)) * k }
        let edge: CGFloat = startsWithBackground ? 32 * k : 2
        let area = extent(layer, place.matrix, p).insetBy(dx: -edge, dy: -edge)
            .intersection(place.bounds.insetBy(dx: -reach, dy: -reach))
        guard !area.isEmpty, area.width.isFinite else { return }
        let origin = CGPoint(x: area.minX.rounded(.down), y: area.minY.rounded(.down))
        let (picture, size) = texture(CGSize(width: area.maxX - origin.x, height: area.maxY - origin.y))
        if castsPicture, place.opacity * p.opacity < 0.999 {
            // The shadow must not show through what casts it.
            let flat = Surface(picture, origin, size)
            var solid = p
            solid.opacity = 1
            let own = Place(matrix: place.matrix, bounds: flat.area, isStill: place.isStill)
            drawAsPicture(layer, solid, own, on: flat, castsPicture: true)
            close(flat)
            var i = picturePlace(origin, size, s)
            i.kind = Item.Effect.composite.rawValue
            i.clip = place.clip
            i.opacity = place.opacity * p.opacity
            s.used.append(picture)
            return add(i, .effect, first: picture, on: s)
        }
        let inner = Surface(picture, origin, size)
        let own = Place(matrix: place.matrix, bounds: inner.area, isStill: place.isStill)
        if startsWithBackground {
            let below = copy(of: s)
            var i = picturePlace(s.origin, s.size, inner)
            i.kind = Item.Effect.composite.rawValue
            add(i, .effect, first: below, on: inner)
            s.used.append(below)
        }
        if !castsPicture { drawSimpleShadow(p, layer, own, on: inner) }
        drawInside(layer, p, own, on: inner)
        close(inner)
        var result = picture
        s.used.append(picture)

        if let mask = layer.mask {
            let (id, _) = texture(size)
            let shape = Surface(id, origin, size)
            draw(mask, own, on: shape)
            close(shape)
            let (masked, _) = texture(size)
            let both = Surface(masked, origin, size)
            var i = picturePlace(origin, size, both)
            i.kind = Item.Effect.composite.rawValue
            i.p1.z = 1
            add(i, .effect, first: result, second: id, on: both)
            finish(both)
            s.used += [id, masked]
            result = masked
        }
        for case .blur(let b) in p.filters where b > 0.01 {
            let (id, _) = blur(result, size, Double(b * k), on: s)
            // Back to full size, so what follows can treat it like any picture.
            let (full, _) = texture(size)
            let large = Surface(full, origin, size)
            var i = picturePlace(origin, size, large)
            i.kind = Item.Effect.composite.rawValue
            add(i, .effect, first: id, on: large)
            finish(large)
            s.used.append(full)
            result = full
        }
        for case .shader(let effect) in p.filters {
            let (id, _) = texture(size)
            let changed = Surface(id, origin, size)
            var i = Item()
            i.matrix = place.matrix
            i.rect = CGRect(origin: .zero, size: p.frame.size).insetBy(
                dx: -effect.reach.width, dy: -effect.reach.height)
            i.grow = 0
            i.start = data.count
            data += effect.values
            add(i, pipeline(effect), first: result, on: changed)
            finish(changed)
            s.used.append(id)
            result = id
        }
        if castsPicture, let shadow = p.shadow {
            var soft = result
            if shadow.blur > 0.01 { soft = blur(result, size, Double(shadow.blur * k), on: s).0 }
            var i = picturePlace(origin, size, s)
            let m = place.matrix
            let dx = m.a * Double(shadow.offset.width) + m.c * Double(shadow.offset.height)
            let dy = m.b * Double(shadow.offset.width) + m.d * Double(shadow.offset.height)
            i.matrix = .move(CGFloat(dx), CGFloat(dy))
            i.uv.x -= Float(dx) / Float(size.width)
            i.uv.y -= Float(dy) / Float(size.height)
            i.kind = Item.Effect.silhouette.rawValue
            i.color = shadow.color
            i.clip = place.clip
            i.opacity = place.opacity * p.opacity
            add(i, .effect, first: soft, on: s)
        }
        var i = picturePlace(origin, size, s)
        i.kind = Item.Effect.composite.rawValue
        i.clip = place.clip
        i.opacity = place.opacity * p.opacity
        if let start = colorFilter(p.filters) { i.p1.x = Float(start) }
        if p.blend == .normal {
            add(i, .effect, first: result, on: s)
        } else {
            i.p1.y = Float(p.blend.rawValue)
            let below = copy(of: s)
            s.used.append(below)
            add(i, .replace, first: result, second: below, on: s)
        }
    }

    private func pipeline(_ effect: ShaderEffect) -> Pipeline {
        if let known = shaders[effect.call] { return known }
        let new = Pipeline(rawValue: Pipeline.material.rawValue + 1 + shaders.count)
        shaders[effect.call] = new
        commands.begin(.pipeline, new.rawValue, 1)
        commands.add(effect.shader)
        return new
    }

    /// An item that covers a picture's area, with coordinates into the picture.
    private func picturePlace(_ origin: CGPoint, _ size: CGSize, _ s: Surface) -> Item {
        var i = Item()
        i.rect = CGRect(origin: origin, size: size).intersection(s.area)
        i.grow = 0
        i.uv = SIMD4(
            Float((s.origin.x - origin.x) / size.width), Float((s.origin.y - origin.y) / size.height),
            Float(1 / size.width), Float(1 / size.height))
        return i
    }

    /// Blurs a texture. The result is smaller when the blur is wide, which cannot be seen. Returns it with its scale.
    /// Of a part, what lies around it is not in the result. The result is that part, or the whole picture, but smaller.
    private func blur(
        _ source: Int, _ size: CGSize, _ sigma: Double, part: CGRect? = nil, on s: Surface
    ) -> (Int, Double) {
        // One pass of the shader reaches 32 pixels, which has to be three standard deviations.
        let shrink = sigma > 42 ? 8.0 : sigma > 10 ? 4 : sigma > 4 ? 2 : 1
        var small = (part?.size ?? size)
        func divide(_ by: Double) {
            small = CGSize(width: (small.width / by).rounded(.up), height: (small.height / by).rounded(.up))
        }
        var now = source
        func pass(_ change: (inout Item) -> Void) {
            let id = exactTexture(small)
            let target = Surface(id, .zero, small)
            var i = Item()
            i.rect = target.area
            i.grow = 0
            i.uv = SIMD4(0, 0, Float(1 / small.width), Float(1 / small.height))
            change(&i)
            add(i, .effect, first: now, on: target)
            finish(target)
            s.used.append(id)
            now = id
        }
        if shrink > 1 || part != nil {
            // Four points of the shader see 16 pixels, so the largest step takes two passes.
            let first = min(shrink, 4)
            divide(first)
            pass {
                $0.kind = Item.Effect.shrink.rawValue
                $0.p0 = SIMD4(Float(1 / size.width), Float(1 / size.height), Float(first / 4), 0)
                if let part {
                    $0.uv = SIMD4(
                        Float(part.minX / size.width), Float(part.minY / size.height),
                        Float(part.width / small.width / size.width), Float(part.height / small.height / size.height))
                }
            }
        }
        if shrink > 4 {
            let before = small
            divide(2)
            pass {
                $0.kind = Item.Effect.shrink.rawValue
                $0.p0 = SIMD4(Float(1 / before.width), Float(1 / before.height), 0.5, 0)
            }
        }
        for direction in [SIMD2<Float>(1, 0), SIMD2(0, 1)] {
            pass {
                $0.kind = Item.Effect.blur.rawValue
                $0.p0 = SIMD4(
                    direction.x / Float(small.width), direction.y / Float(small.height), Float(sigma / shrink), 0)
            }
        }
        return (now, 1 / shrink)
    }

    /// Three rows that turn a color into its filtered one and one with an alpha threshold, or nil if the filters change no colors.
    private func colorFilter(_ filters: [Filter]) -> Int? {
        typealias Row = SIMD4<Double>
        var m = [Row(1, 0, 0, 0), Row(0, 1, 0, 0), Row(0, 0, 1, 0)]
        var changes = false
        var threshold = SIMD4<Float>.zero
        func apply(_ n: [Row]) {
            changes = true
            m = n.map { r in
                var out = m[0] * r.x + m[1] * r.y + m[2] * r.z
                out.w += r.w
                return out
            }
        }
        func vivid(_ s: Double) -> [Row] {
            let g = Row(0.2126, 0.7152, 0.0722, 0) * (1 - s)
            return [g + Row(s, 0, 0, 0), g + Row(0, s, 0, 0), g + Row(0, 0, s, 0)]
        }
        for f in filters {
            switch f {
            case .blur, .shader: continue
            case .alphaThreshold(let min, let max, let c):
                apply([Row(0, 0, 0, Double(c.r)), Row(0, 0, 0, Double(c.g)), Row(0, 0, 0, Double(c.b))])
                threshold = SIMD4(Float(min), Float(max), Float(c.a), 1)
            case .brightness(let v): apply([Row(1, 0, 0, v), Row(0, 1, 0, v), Row(0, 0, 1, v)])
            case .contrast(let v):
                let o = 0.5 - 0.5 * v
                apply([Row(v, 0, 0, o), Row(0, v, 0, o), Row(0, 0, v, o)])
            case .saturation(let v): apply(vivid(v))
            case .grayscale(let v): apply(vivid(1 - v))
            case .invert(let v):
                let k = 1 - 2 * v
                apply([Row(k, 0, 0, v), Row(0, k, 0, v), Row(0, 0, k, v)])
            case .multiply(let c):
                apply([Row(Double(c.r), 0, 0, 0), Row(0, Double(c.g), 0, 0), Row(0, 0, Double(c.b), 0)])
            case .hueRotation(let a):
                // The matrix of the W3C's Filter Effects specification.
                let (c, s) = (cos(a), sin(a))
                apply([
                    Row(0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928, 0),
                    Row(0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283, 0),
                    Row(0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072, 0),
                ])
            }
        }
        guard changes else { return nil }
        let start = data.count
        for r in m { data.append(SIMD4<Float>(r)) }
        data.append(threshold)
        return start
    }

    // MARK: Materials

    /// A copy of what a surface shows so far. It is kept until something is drawn over it.
    private func copy(of s: Surface) -> Int {
        finish(s, keepsUsed: true)
        let id = exactTexture(s.size)
        commands.begin(.copy, s.texture, id, Int(s.size.width), Int(s.size.height))
        return id
    }
    private func exactTexture(_ size: CGSize) -> Int {
        let (w, h) = (Int(size.width), Int(size.height))
        if let id = free[w << 16 | h]?.popLast() { return id }
        let id = GraphicsNames.next()
        sizes[id] = (w, h)
        commands.begin(.texture, id, w, h)
        return id
    }

    private func materialItem(_ kind: Item.Surface, _ shape: Silhouette, _ box: CGRect, _ place: Place) -> Item {
        var i = item(.rounded, box, place)
        i.kind = kind.rawValue
        if case .rounded(let corners, let smooth) = shape {
            i.corners = corners
            i.isSmooth = smooth
        }
        if shape == .ellipse { i.corners = Corners(min(box.width, box.height) / 2) }
        return i
    }
    /// A rectangle that covers a piece of glass and all that flows into it.
    private func glassItem(
        _ kind: Item.Surface, _ g: Glass, _ shape: Silhouette, _ box: CGRect, _ place: Place
    ) -> Item {
        var i = materialItem(kind, shape, box, place)
        if !g.merged.isEmpty {
            i.start = data.count
            i.count = g.merged.count
            i.flag = g.spacing
            for d in g.merged {
                data.append(SIMD4(d.frame))
                data.append(SIMD4(d.corners))
            }
            let whole = g.extent(box)
            i.grow += max(
                box.minX - whole.minX, whole.maxX - box.maxX, box.minY - whole.minY, whole.maxY - box.maxY)
        }
        return i
    }

    private func drawMaterial(_ shape: Silhouette, _ material: Material, _ box: CGRect, _ place: Place, on s: Surface) {
        var i: Item
        var sigma: Double
        switch material {
        case .frosted(let f):
            i = materialItem(.frosted, shape, box, place)
            i.p0 = SIMD4(Float(f.saturation), Float(f.chroma), Float(f.tone[4]), 0)
            i.p1 = SIMD4(f.tone[0..<4].map(Float.init))
            sigma = Double(f.blur)
        case .glass(let g):
            i = glassItem(.glass, g, shape, box, place)
            i.color = g.tint
            // Specs/Materials/LiquidGlass.md: smaller pieces bend less.
            let share = min(1, min(box.width, box.height) / 64)
            i.p0 = SIMD4(
                Float(g.saturation), Float(g.rim * share.squareRoot()), Float(g.bend * pow(share, 1.75)),
                Float(g.highlight))
            i.p1 = SIMD4(Float(g.lift), Float(g.shade), 0, 0)
            sigma = Double(g.blur)
        }
        sigma = max(sigma * place.matrix.size, 0.1)

        let touches = place.matrix(box.insetBy(dx: -i.grow, dy: -i.grow)).offsetBy(dx: -s.origin.x, dy: -s.origin.y)
        guard touches.intersects(CGRect(origin: .zero, size: s.size)),
            touches.offsetBy(dx: s.origin.x, dy: s.origin.y).intersects(place.bounds)
        else { return }
        // Materials next to each other can use the same copy.
        if s.copy == nil || s.since.contains(where: { $0.insetBy(dx: -8, dy: -8).intersects(touches) }) {
            for (id, _) in s.blurred.values { s.used.append(id) }
            if let old = s.copy { s.used.append(old) }
            s.blurred = [:]
            s.copy = copy(of: s)
            s.since = []
        }
        if case .frosted = material {
            // It blurs only what lies inside its own bounds, so nothing around it comes in.
            let seen = touches.intersection(CGRect(origin: .zero, size: s.size))
            let part = CGRect(
                x: seen.minX.rounded(.up), y: seen.minY.rounded(.up),
                width: max(1, seen.maxX.rounded(.down) - seen.minX.rounded(.up)),
                height: max(1, seen.maxY.rounded(.down) - seen.minY.rounded(.up)))
            let (id, _) = blur(s.copy!, s.size, sigma, part: part, on: s)
            i.uv = SIMD4(
                Float(-part.minX / part.width), Float(-part.minY / part.height), Float(1 / part.width),
                Float(1 / part.height))
            return add(i, .material, first: id, second: s.copy!, on: s)
        }
        let key = Int(sigma * 16)
        if s.blurred[key] == nil {
            let before = s.used
            let (id, share) = blur(s.copy!, s.size, sigma, on: s)
            s.used = before + s.used.dropFirst(before.count).filter { $0 != id }
            s.blurred[key] = (id, share)
        }
        i.uv = SIMD4(0, 0, Float(1 / s.size.width), Float(1 / s.size.height))
        add(i, .material, first: s.blurred[key]!.0, second: s.copy!, on: s)
    }
}

extension Silhouette {
    var isOutline: Bool { if case .outline = self { true } else { false } }

    /// The silhouette as lines and curves.
    package func outline(in r: CGRect) -> Outline {
        switch self {
        case .outline(let o, _): return o
        case .ellipse: return .ellipse(in: r)
        case .rounded(let c, _): return .rounded(r, c)
        }
    }
}

extension Outline {
    package static func ellipse(in r: CGRect) -> Outline {
        let k: CGFloat = 0.5523
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
            CGPoint(x: r.midX + x * r.width / 2, y: r.midY + y * r.height / 2)
        }
        return Outline([
            .move(p(1, 0)), .cubic(p(1, k), p(k, 1), p(0, 1)), .cubic(p(-k, 1), p(-1, k), p(-1, 0)),
            .cubic(p(-1, -k), p(-k, -1), p(0, -1)), .cubic(p(k, -1), p(1, -k), p(1, 0)), .close,
        ])
    }
    package static func rounded(_ r: CGRect, _ c: Corners) -> Outline {
        let m = min(r.width, r.height) / 2
        let q = [c.topLeft, c.topRight, c.bottomRight, c.bottomLeft].map { min(max(0, $0), m) }
        let k: CGFloat = 0.4477
        return Outline([
            .move(CGPoint(x: r.minX + q[0], y: r.minY)), .line(CGPoint(x: r.maxX - q[1], y: r.minY)),
            .cubic(
                CGPoint(x: r.maxX - q[1] * k, y: r.minY), CGPoint(x: r.maxX, y: r.minY + q[1] * k),
                CGPoint(x: r.maxX, y: r.minY + q[1])),
            .line(CGPoint(x: r.maxX, y: r.maxY - q[2])),
            .cubic(
                CGPoint(x: r.maxX, y: r.maxY - q[2] * k), CGPoint(x: r.maxX - q[2] * k, y: r.maxY),
                CGPoint(x: r.maxX - q[2], y: r.maxY)),
            .line(CGPoint(x: r.minX + q[3], y: r.maxY)),
            .cubic(
                CGPoint(x: r.minX + q[3] * k, y: r.maxY), CGPoint(x: r.minX, y: r.maxY - q[3] * k),
                CGPoint(x: r.minX, y: r.maxY - q[3])),
            .line(CGPoint(x: r.minX, y: r.minY + q[0])),
            .cubic(
                CGPoint(x: r.minX, y: r.minY + q[0] * k), CGPoint(x: r.minX + q[0] * k, y: r.minY),
                CGPoint(x: r.minX + q[0], y: r.minY)), .close,
        ])
    }
}
