public enum CGBlendMode: Int32, Sendable {
    case normal, multiply, screen, overlay, darken, lighten, colorDodge, colorBurn, softLight, hardLight, difference,
        exclusion, hue, saturation, color, luminosity, clear, copy, sourceIn, sourceOut, sourceAtop, destinationOver,
        destinationIn, destinationOut, destinationAtop, xor, plusDarker, plusLighter

    /// What the browser's canvas calls it.
    var name: String {
        switch self {
        case .normal: "source-over"
        case .multiply: "multiply"
        case .screen: "screen"
        case .overlay: "overlay"
        case .darken: "darken"
        case .lighten: "lighten"
        case .colorDodge: "color-dodge"
        case .colorBurn: "color-burn"
        case .softLight: "soft-light"
        case .hardLight: "hard-light"
        case .difference: "difference"
        case .exclusion: "exclusion"
        case .hue: "hue"
        case .saturation: "saturation"
        case .color: "color"
        case .luminosity: "luminosity"
        case .copy: "copy"
        case .clear, .destinationOut: "destination-out"
        case .sourceIn: "source-in"
        case .sourceOut: "source-out"
        case .sourceAtop: "source-atop"
        case .destinationOver: "destination-over"
        case .destinationIn: "destination-in"
        case .destinationAtop: "destination-atop"
        case .xor: "xor"
        case .plusDarker: "darken"
        case .plusLighter: "lighter"
        }
    }
}
public enum CGInterpolationQuality: Int32, Sendable { case `default`, none, low, medium, high }
public enum CGPathDrawingMode: Int32, Sendable { case fill, eoFill, stroke, fillStroke, eoFillStroke }
public enum CGTextDrawingMode: Int32, Sendable {
    case fill, stroke, fillStroke, invisible, fillClip, strokeClip, fillStrokeClip, clip
}

/// Records what is drawn. The page repeats it when the result is shown or its pixels are read.
public final class CGContext: @unchecked Sendable {
    private struct State {
        var transform = CGAffineTransform.identity
        var fill = RGBA.black, stroke = RGBA.black, pen = StrokeStyle(), isPixelated = false
    }
    let size: CGSize
    public let width: Int, height: Int, bitsPerComponent: Int, bytesPerRow: Int, colorSpace: CGColorSpace?
    public let bitmapInfo: CGBitmapInfo
    private var state = State(), saved: [State] = []
    /// In the coordinates before any transform, because it stays where it is when the transform changes.
    private var shape = Path()
    private(set) var steps: [Sketch.Step] = []
    /// Whether anything can be seen so far.
    private(set) var isEmpty = true

    /// The bitmap's memory. The app reads and writes it between drawing.
    private var memory: UnsafeMutableRawBufferPointer?, ownsMemory = false
    private let format: PixelFormat?

    /// Has its origin at the top, as UIKit does.
    init(size: CGSize, scale: CGFloat) {
        self.size = size
        width = max(1, Int((size.width * scale).rounded(.up)))
        height = max(1, Int((size.height * scale).rounded(.up)))
        bitsPerComponent = 8
        bytesPerRow = width * 4
        colorSpace = CGColorSpace(name: CGColorSpace.sRGB)
        bitmapInfo = CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue)
        format = PixelFormat(bitsPerComponent: 8, bitsPerPixel: 32, info: bitmapInfo, space: nil)
    }

    /// A bitmap, which has its origin at the bottom.
    public init?(
        data: UnsafeMutableRawPointer?, width: Int, height: Int, bitsPerComponent: Int, bytesPerRow: Int,
        space: CGColorSpace, bitmapInfo: UInt32
    ) {
        guard width > 0, height > 0 else { return nil }
        let alpha = CGImageAlphaInfo(rawValue: bitmapInfo & 0x1F) ?? .none
        // Core Graphics cannot draw into these either.
        if alpha == .first || alpha == .last || (space.model == .rgb && alpha == .none) { return nil }
        self.width = width
        self.height = height
        size = CGSize(width: width, height: height)
        self.bitsPerComponent = bitsPerComponent
        let bytes = alpha == .alphaOnly || space.model == .monochrome ? 1 : 4
        let row = width * bytes * max(1, bitsPerComponent / 8)
        self.bytesPerRow = bytesPerRow > 0 ? bytesPerRow : (row + 63) / 64 * 64
        colorSpace = space
        self.bitmapInfo = CGBitmapInfo(rawValue: bitmapInfo)
        format = PixelFormat(
            bitsPerComponent: bitsPerComponent, bitsPerPixel: bytes * 8, info: self.bitmapInfo, space: space)
        steps.append(.transform([1, 0, 0, -1, 0, CGFloat(height)]))
        if let data {
            memory = .init(start: data, count: self.bytesPerRow * height)
            if let before = remembered(), before.contains(where: { $0 != 0 }) {
                let picture = Picture(.pixels(before), width: width, height: height)
                steps.insert(.image(picture, CGRect(origin: .zero, size: size), isPixelated: false), at: 0)
            }
        }
    }
    public convenience init?(
        data: UnsafeMutableRawPointer?, width: Int, height: Int, bitsPerComponent: Int, bytesPerRow: Int,
        space: CGColorSpace, bitmapInfo: CGBitmapInfo
    ) {
        self.init(
            data: data, width: width, height: height, bitsPerComponent: bitsPerComponent, bytesPerRow: bytesPerRow,
            space: space, bitmapInfo: bitmapInfo.rawValue)
    }
    deinit { if ownsMemory { memory?.deallocate() } }

    // MARK: Results

    private func remembered() -> [UInt8]? {
        guard let memory, let format else { return nil }
        return format.read(.init(memory), width: width, height: height, bytesPerRow: bytesPerRow)
    }
    /// Unfinished states and groups end here, or the page would draw into them.
    func picture(isScalable: Bool = false) -> Picture {
        let sketch = Sketch(size: size, steps: steps)
        return Picture(.sketch(sketch), width: width, height: height, isScalable: isScalable)
    }
    private func store() {
        guard let memory, let format else { return }
        guard let pixels = picture().pixels() else {
            return Host.warn("The pixels of a bitmap were read before the browser had decoded an image in it")
        }
        format.write(pixels, to: memory, width: width, height: height, bytesPerRow: bytesPerRow)
    }
    /// The memory with the pixels, which follows all that is drawn from now on.
    public var data: UnsafeMutableRawPointer? {
        if memory == nil {
            memory = .allocate(byteCount: bytesPerRow * height, alignment: 16)
            memory!.initializeMemory(as: UInt8.self, repeating: 0)
            ownsMemory = true
            store()
        }
        return memory?.baseAddress
    }
    public func makeImage() -> CGImage? {
        let alpha = CGImageAlphaInfo(rawValue: bitmapInfo.rawValue & 0x1F)
        let isOpaque = alpha == .noneSkipFirst || alpha == .noneSkipLast || alpha == CGImageAlphaInfo.none
        if let pixels = remembered() {
            return CGImage(Picture(.pixels(pixels), width: width, height: height), isOpaque: isOpaque)
        }
        return CGImage(picture(), isOpaque: isOpaque)
    }

    private func paint(_ new: Sketch.Step...) {
        steps += new
        isEmpty = false
        if memory != nil { store() }
    }

    // MARK: State

    public func saveGState() {
        saved.append(state)
        steps.append(.save)
    }
    public func restoreGState() {
        guard let last = saved.popLast() else { return }
        state = last
        steps.append(.restore)
    }
    public var ctm: CGAffineTransform { state.transform }
    public var userSpaceToDeviceSpaceTransform: CGAffineTransform { state.transform }
    public func concatenate(_ t: CGAffineTransform) {
        state.transform = t.concatenating(state.transform)
        steps.append(.transform([t.a, t.b, t.c, t.d, t.tx, t.ty]))
    }
    public func translateBy(x: CGFloat, y: CGFloat) { concatenate(.init(translationX: x, y: y)) }
    public func scaleBy(x: CGFloat, y: CGFloat) { concatenate(.init(scaleX: x, y: y)) }
    public func rotate(by angle: CGFloat) { concatenate(.init(rotationAngle: angle)) }

    public func setLineWidth(_ width: CGFloat) { state.pen.lineWidth = width }
    public func setLineCap(_ cap: CGLineCap) { state.pen.lineCap = cap }
    public func setLineJoin(_ join: CGLineJoin) { state.pen.lineJoin = join }
    public func setMiterLimit(_ limit: CGFloat) { state.pen.miterLimit = limit }
    public func setLineDash(phase: CGFloat, lengths: [CGFloat]) {
        state.pen.dash = lengths
        state.pen.dashPhase = phase
    }
    public func setFlatness(_ flatness: CGFloat) {}
    public func setAlpha(_ alpha: CGFloat) { steps.append(.opacity(alpha)) }
    public func setBlendMode(_ mode: CGBlendMode) { steps.append(.blend(mode.name)) }
    public func setShouldAntialias(_ on: Bool) {}
    public func setAllowsAntialiasing(_ on: Bool) {}
    public func setShouldSmoothFonts(_ on: Bool) {}
    public func setRenderingIntent(_ intent: CGColorRenderingIntent) {}
    public var interpolationQuality: CGInterpolationQuality {
        get { state.isPixelated ? .none : .default }
        set { state.isPixelated = newValue == .none }
    }
    /// `blur` is twice the deviation.
    public func setShadow(offset: CGSize, blur: CGFloat, color: CGColor?) {
        steps.append(.shadow(color.map { Shadow(color: $0.rgba, blur: blur / 2, offset: offset) }))
    }
    public func setShadow(offset: CGSize, blur: CGFloat) {
        setShadow(offset: offset, blur: blur, color: CGColor(gray: 0, alpha: 1 / 3))
    }

    public func setFillColor(_ color: CGColor) { state.fill = color.rgba }
    public func setStrokeColor(_ color: CGColor) { state.stroke = color.rgba }
    public func setFillColor(red: CGFloat, green: CGFloat, blue: CGFloat, alpha: CGFloat) {
        state.fill = RGBA(red, green, blue, alpha)
    }
    public func setStrokeColor(red: CGFloat, green: CGFloat, blue: CGFloat, alpha: CGFloat) {
        state.stroke = RGBA(red, green, blue, alpha)
    }
    public func setFillColor(gray: CGFloat, alpha: CGFloat) { state.fill = RGBA(gray, gray, gray, alpha) }
    public func setStrokeColor(gray: CGFloat, alpha: CGFloat) { state.stroke = RGBA(gray, gray, gray, alpha) }
    public func setFillColorSpace(_ space: CGColorSpace) {}
    public func setStrokeColorSpace(_ space: CGColorSpace) {}
    var fillColor: RGBA { state.fill }

    // MARK: Paths

    /// Adds to the path in the coordinates of now.
    private func add(_ draw: (inout Path) -> Void) {
        var here = Path()
        // Lines and curves go on from the last point.
        let last = shape.currentPoint?.applying(state.transform.inverted())
        if let last { here.move(to: last) }
        let start = here.e.count
        draw(&here)
        here.e.removeFirst(start)
        shape.e += here.applying(state.transform).e
    }
    public func beginPath() { shape = Path() }
    public func closePath() { shape.closeSubpath() }
    public func move(to p: CGPoint) { add { $0.move(to: p) } }
    public func addLine(to p: CGPoint) { add { $0.addLine(to: p) } }
    public func addLines(between points: [CGPoint]) { add { $0.addLines(points) } }
    public func addRect(_ rect: CGRect) { add { $0.addRect(rect) } }
    public func addRects(_ rects: [CGRect]) { for rect in rects { addRect(rect) } }
    public func addEllipse(in rect: CGRect) { add { $0.addEllipse(in: rect) } }
    public func addQuadCurve(to p: CGPoint, control: CGPoint) { add { $0.addQuadCurve(to: p, control: control) } }
    public func addCurve(to p: CGPoint, control1: CGPoint, control2: CGPoint) {
        add { $0.addCurve(to: p, control1: control1, control2: control2) }
    }
    public func addArc(
        center: CGPoint, radius: CGFloat, startAngle: CGFloat, endAngle: CGFloat, clockwise: Bool
    ) {
        add {
            $0.addArc(
                center: center, radius: radius, startAngle: .radians(startAngle), endAngle: .radians(endAngle),
                clockwise: clockwise)
        }
    }
    public func addArc(tangent1End: CGPoint, tangent2End: CGPoint, radius: CGFloat) {
        add { $0.addArc(tangent1End: tangent1End, tangent2End: tangent2End, radius: radius) }
    }
    public func addPath(_ path: CGPath) { add { $0.addPath(path.path) } }
    public var path: CGPath? { shape.isEmpty ? nil : CGPath(local) }
    public var isPathEmpty: Bool { shape.isEmpty }
    public var currentPointOfPath: CGPoint { local.currentPoint ?? .zero }
    public var boundingBoxOfPath: CGRect { CGPath(local).boundingBoxOfPath }
    public var boundingBoxOfClipPath: CGRect {
        CGRect(origin: .zero, size: size).applying(state.transform.inverted())
    }
    private var local: Path { shape.applying(state.transform.inverted()) }
    private func finish() -> Path {
        defer { shape = Path() }
        return local
    }

    // MARK: Painting

    private func fill(_ path: Path, isEvenOdd: Bool = false) {
        paint(.fill(path.outline, .color(state.fill), isEvenOdd: isEvenOdd))
    }
    private func stroke(_ path: Path) { paint(.stroke(path.outline, .color(state.stroke), state.pen.pen)) }
    public func drawPath(using mode: CGPathDrawingMode) {
        let path = finish()
        if mode != .stroke { fill(path, isEvenOdd: mode == .eoFill || mode == .eoFillStroke) }
        if mode != .fill, mode != .eoFill { stroke(path) }
    }
    public func fillPath(using rule: CGPathFillRule = .winding) { fill(finish(), isEvenOdd: rule == .evenOdd) }
    public func strokePath() { stroke(finish()) }
    public func fill(_ rect: CGRect) { fill(Path(rect)) }
    public func fill(_ rects: [CGRect]) { for rect in rects { fill(rect) } }
    public func fillEllipse(in rect: CGRect) { fill(Path(ellipseIn: rect)) }
    public func stroke(_ rect: CGRect) { stroke(Path(rect)) }
    public func stroke(_ rect: CGRect, width: CGFloat) {
        var pen = state.pen.pen
        pen.width = width
        paint(.stroke(Path(rect).outline, .color(state.stroke), pen))
    }
    public func strokeEllipse(in rect: CGRect) { stroke(Path(ellipseIn: rect)) }
    public func strokeLineSegments(between points: [CGPoint]) {
        var path = Path()
        for i in stride(from: 0, to: points.count - 1, by: 2) { path.addLines([points[i], points[i + 1]]) }
        stroke(path)
    }
    public func clear(_ rect: CGRect) { paint(.clear(rect)) }

    public func clip(using rule: CGPathFillRule = .winding) {
        steps.append(.clip(finish().outline, isEvenOdd: rule == .evenOdd))
    }
    public func clip(to rect: CGRect) { steps.append(.clip(Path(rect).outline, isEvenOdd: false)) }
    public func clip(to rects: [CGRect]) {
        var path = Path()
        for rect in rects { path.addRect(rect) }
        steps.append(.clip(path.outline, isEvenOdd: false))
    }
    public func clip(to rect: CGRect, mask: CGImage) { Host.warn("Clipping to an image is not supported yet") }

    /// Images stand upright when y goes up.
    public func draw(_ image: CGImage, in rect: CGRect, byTiling: Bool = false) {
        guard !byTiling else { return tile(image, rect) }
        paint(
            .save, .transform([1, 0, 0, -1, 0, 2 * rect.minY + rect.height]),
            .image(image.picture, rect, isPixelated: state.isPixelated), .restore)
    }
    private func tile(_ image: CGImage, _ rect: CGRect) {
        guard rect.width >= 1, rect.height >= 1 else { return }
        let area = boundingBoxOfClipPath
        for x in Int(
            ((area.minX - rect.minX) / rect.width).rounded(.down))..<Int(
                ((area.maxX - rect.minX) / rect.width).rounded(.up))
        {
            for y in Int(
                ((area.minY - rect.minY) / rect.height).rounded(.down))..<Int(
                    ((area.maxY - rect.minY) / rect.height).rounded(.up))
            {
                draw(image, in: rect.offsetBy(dx: CGFloat(x) * rect.width, dy: CGFloat(y) * rect.height))
            }
        }
    }
    func drawBlurred(_ image: Picture, in rect: CGRect, radius: CGFloat) {
        paint(.save, .filter("blur(\(radius)px)"), .image(image, rect, isPixelated: false), .restore)
    }
    /// Images stand upright when y goes down.
    func drawDown(_ image: Picture, in rect: CGRect) {
        paint(.image(image, rect, isPixelated: state.isPixelated))
    }

    private func gradient(_ kind: GradientFill.Kind, _ g: CGGradient) {
        paint(.fill(Path(boundingBoxOfClipPath).outline, .gradient(GradientFill(kind, g.stops)), isEvenOdd: false))
    }
    public func drawLinearGradient(
        _ g: CGGradient, start: CGPoint, end: CGPoint, options: CGGradientDrawingOptions
    ) {
        if options == [.drawsBeforeStartLocation, .drawsAfterEndLocation] { return gradient(.linear(start, end), g) }
        // Clear past the ends that the color does not go on after.
        var ended = g.stops
        if !options.contains(.drawsBeforeStartLocation), let first = ended.first {
            ended.insert(.init(first.color.faded(0), first.at), at: 0)
        }
        if !options.contains(.drawsAfterEndLocation), let last = ended.last {
            ended.append(.init(last.color.faded(0), last.at))
        }
        paint(
            .fill(
                Path(boundingBoxOfClipPath).outline, .gradient(GradientFill(.linear(start, end), ended)),
                isEvenOdd: false))
    }
    public func drawRadialGradient(
        _ g: CGGradient, startCenter: CGPoint, startRadius: CGFloat, endCenter: CGPoint, endRadius: CGFloat,
        options: CGGradientDrawingOptions
    ) {
        if startCenter != endCenter { Host.warn("Radial gradients between two centers are drawn around the second") }
        let fill = Fill.gradient(GradientFill(.radial(endCenter, startRadius, endRadius), g.stops))
        let (outer, inner) = (Path(CGPath.circle(endCenter, endRadius)), Path(CGPath.circle(endCenter, startRadius)))
        var area = options.contains(.drawsAfterEndLocation) ? Path(boundingBoxOfClipPath) : outer
        if !options.contains(.drawsBeforeStartLocation), startRadius > 0 { area.addPath(inner) }
        paint(.fill(area.outline, fill, isEvenOdd: true))
    }

    public func beginTransparencyLayer(auxiliaryInfo: CFDictionary?) { steps.append(.beginGroup) }
    public func beginTransparencyLayer(in rect: CGRect, auxiliaryInfo: CFDictionary?) { steps.append(.beginGroup) }
    public func endTransparencyLayer() { paint(.endGroup) }
    public func flush() {}
    public func synchronize() {}

    // MARK: Text

    /// Where the next line of text starts, and how its glyphs are turned.
    public var textPosition = CGPoint.zero
    public var textMatrix = CGAffineTransform.identity
    public func setTextDrawingMode(_ mode: CGTextDrawingMode) {}
    /// - Parameter isUp: Whether the text stands upright when y goes up.
    func draw(_ text: String, _ face: FontFace, _ fill: Fill, at p: CGPoint, isUp: Bool) {
        guard isUp else { return paint(.text(text, face, fill, p)) }
        paint(
            .save, .transform([1, 0, 0, 1, p.x, p.y]),
            .transform([textMatrix.a, textMatrix.b, textMatrix.c, textMatrix.d, 0, 0]),
            .transform([1, 0, 0, -1, 0, 0]),
            .text(text, face, fill, .zero), .restore)
    }
}

extension CGPath {
    fileprivate static func circle(_ center: CGPoint, _ radius: CGFloat) -> CGPath {
        let box = CGRect(x: center.x - radius, y: center.y - radius, width: radius * 2, height: radius * 2)
        return CGPath(ellipseIn: box, transform: nil)
    }
}
extension CGContext {
    /// The page shows nothing brighter than white, so a context has no headroom to set.
    public func setEDRTargetHeadroom(_ headroom: Float) -> Bool { false }
}
