import Foundation
import Graphics
import Layers

/// Copies of a context draw on the same canvas, each with a transform, clips and filters of its own.
public struct GraphicsContext {
    public let environment: EnvironmentValues
    let canvas: CanvasPage, sheet: CanvasSheet

    public var opacity = 1.0
    public var blendMode = BlendMode.normal
    public var transform = CGAffineTransform.identity
    /// Filters and clips in the order they were added. What is added later is closer to the drawing.
    private var surroundings: [Surrounding] = []
    private enum Surrounding {
        case filter((inout LayerProperties) -> Void)
        case shape(Silhouette)
        case layer(LayerSpec)
    }

    init(environment: EnvironmentValues, canvas: CanvasPage, sheet: CanvasSheet) {
        self.environment = environment
        self.canvas = canvas
        self.sheet = sheet
    }

    /// How much larger the transform makes things.
    private var scale: CGFloat { abs(transform.a * transform.d - transform.b * transform.c).squareRoot() }

    public mutating func concatenate(_ m: CGAffineTransform) { transform = m.concatenating(transform) }
    public mutating func translateBy(x: CGFloat, y: CGFloat) { transform = transform.translatedBy(x: x, y: y) }
    public mutating func scaleBy(x: CGFloat, y: CGFloat) { transform = transform.scaledBy(x: x, y: y) }
    public mutating func rotate(by a: Angle) { transform = transform.rotated(by: a.radians) }

    // MARK: Shapes

    private func fill(_ s: Shading, _ area: CGRect) -> Fill {
        switch s.kind {
        case .style(let style):
            // Styles place their gradients in the shape. Here they are in the canvas.
            func at(_ p: CGPoint) -> CGPoint {
                CGPoint(x: area.minX + p.x * area.width, y: area.minY + p.y * area.height)
            }
            guard case .gradient(var g) = style.paint(environment).fill else { return style.paint(environment).fill }
            if case .linear(let a, let b) = g.kind { g.kind = .linear(at(a), at(b)) }
            if case .radial(let c, let r0, let r1) = g.kind { g.kind = .radial(at(c), r0, r1) }
            if case .angular(let c, let a, let b) = g.kind { g.kind = .angular(at(c), a, b) }
            return .gradient(g)
        case .linear(let g, let a, let b):
            return .gradient(
                GradientFill(.linear(a.applying(transform), b.applying(transform)), g.stops(environment)))
        case .radial(let g, let c, let r0, let r1):
            return .gradient(
                GradientFill(.radial(c.applying(transform), r0 * scale, r1 * scale), g.stops(environment)))
        case .conic(let g, let c, let angle):
            let start = angle.radians + atan2(transform.b, transform.a)
            return .gradient(
                GradientFill(.angular(c.applying(transform), start, start + 2 * .pi), g.stops(environment)))
        }
    }
    private func placed(_ p: Path) -> Path { transform == .identity ? p : p.applying(transform) }

    public func fill(_ path: Path, with shading: Shading, style: FillStyle = FillStyle()) {
        let path = placed(path)
        draw(Mark(path.outline, fill(shading, path.boundingRect), isEvenOdd: style.isEOFilled))
    }
    public func stroke(_ path: Path, with shading: Shading, lineWidth: CGFloat = 1) {
        stroke(path, with: shading, style: StrokeStyle(lineWidth: lineWidth))
    }
    public func stroke(_ path: Path, with shading: Shading, style: StrokeStyle) {
        let path = placed(path)
        var pen = style.pen
        pen.width *= scale
        pen.dash = pen.dash.map { $0 * scale }
        pen.phase *= scale
        draw(Mark(path.outline, fill(shading, path.boundingRect), stroke: pen))
    }

    // MARK: Layers

    private func draw(_ mark: Mark) {
        MainActor.assumeIsolated {
            guard surroundings.isEmpty, blendMode == .normal else {
                return draw(canvas.layer(.drawing([mark])))
            }
            var mark = mark
            if opacity < 1 { mark.fill = mark.fill.faded(opacity) }
            sheet.add(mark)
        }
    }
    /// Puts a layer on the canvas behind this context's filters and clips.
    @MainActor private func draw(_ new: LayerSpec, blend: Blend = .normal) {
        var layer = new
        func wrap(_ change: (LayerSpec) -> Void) {
            let around = canvas.layer()
            change(around)
            around.add(layer)
            layer = around
        }
        for surrounding in surroundings.reversed() {
            wrap {
                switch surrounding {
                case .filter(let change): change(&$0.look)
                case .shape(let shape): $0.look.clip = shape
                case .layer(let mask): $0.mask = canvas.copy(mask)
                }
            }
        }
        let blend = blendMode == .normal ? blend : blendMode.blend
        if opacity < 1 || blend != .normal {
            wrap {
                $0.look.opacity = max(0, opacity)
                $0.look.blend = blend
            }
        }
        sheet.add(layer)
    }
    /// A context that draws on a layer of its own and starts with nothing but this one's transform.
    @MainActor private func inner(_ content: (inout GraphicsContext) throws -> Void) rethrows -> LayerSpec {
        let layer = canvas.layer()
        var inner = GraphicsContext(environment: environment, canvas: canvas, sheet: CanvasSheet(layer, canvas))
        inner.transform = transform
        try content(&inner)
        return layer
    }
    public func drawLayer(content: (inout GraphicsContext) throws -> Void) rethrows {
        try MainActor.assumeIsolated { draw(try inner(content)) }
    }

    // MARK: Clips and filters

    public struct ClipOptions: OptionSet, Sendable {
        public let rawValue: UInt32
        public init(rawValue: UInt32) { self.rawValue = rawValue }
        public static let inverse = Self(rawValue: 1)
    }
    private var everything: Path { MainActor.assumeIsolated { Path(CGRect(origin: .zero, size: canvas.size)) } }

    public mutating func clip(to path: Path, style: FillStyle = FillStyle(), options: ClipOptions = []) {
        var path = placed(path)
        if options.contains(.inverse) { path.addPath(everything) }
        surroundings.append(.shape(.outline(path.outline, evenOdd: style.isEOFilled || options.contains(.inverse))))
    }
    /// Shows what follows only where the content of a layer is.
    public mutating func clipToLayer(
        opacity: Double = 1, options: ClipOptions = [], content: (inout GraphicsContext) throws -> Void
    ) rethrows {
        let mask = try MainActor.assumeIsolated {
            let shape = try inner(content)
            shape.look.opacity = opacity
            guard options.contains(.inverse) else { return shape }
            let rest = canvas.layer()
            rest.look.isGroup = true
            rest.add(canvas.layer(.drawing([Mark(everything.outline, .color(.black))])))
            shape.look.blend = .destinationOut
            rest.add(shape)
            return rest
        }
        surroundings.append(.layer(mask))
    }
    public mutating func addFilter(_ filter: Filter) {
        surroundings.append(.filter(filter.change(environment, transform, scale)))
    }

    // MARK: Text, images and symbols

    public struct ResolvedText {
        fileprivate let text: Text, canvas: CanvasPage
        /// Used in place of the text's own color.
        public var shading: Shading?
        fileprivate func element() -> LayoutElement {
            MainActor.assumeIsolated { canvas.element(text.shaded(shading)) }
        }
        public func measure(in size: CGSize) -> CGSize {
            MainActor.assumeIsolated { element().measure(Proposal(size)) }
        }
        public func firstBaseline(in size: CGSize) -> CGFloat {
            MainActor.assumeIsolated {
                let e = element()
                return e.vGuide(.firstTextBaseline, e.measure(Proposal(size)))
            }
        }
        public func lastBaseline(in size: CGSize) -> CGFloat {
            MainActor.assumeIsolated {
                let e = element()
                return e.vGuide(.lastTextBaseline, e.measure(Proposal(size)))
            }
        }
    }
    public struct ResolvedImage {
        fileprivate let image: Image, canvas: CanvasPage, whole: CGSize, start: CGPoint
        /// Without the room that a layout leaves around symbols.
        public let size: CGSize, baseline: CGFloat
        /// Used for images that take a color.
        public var shading: Shading?
    }
    public struct ResolvedSymbol {
        fileprivate let element: LayoutElement
        public let size: CGSize
    }

    public func resolve(_ text: Text) -> ResolvedText { ResolvedText(text: text, canvas: canvas) }
    public func resolve(_ image: Image) -> ResolvedImage {
        MainActor.assumeIsolated {
            let element = canvas.element(image)
            let whole = element.measure(.unspecified)
            let ink = (element as? ImageElement)?.place?.ink ?? CGRect(origin: .zero, size: whole)
            return ResolvedImage(
                image: image, canvas: canvas, whole: whole, start: ink.origin, size: ink.size,
                baseline: element.vGuide(.firstTextBaseline, whole) - ink.minY)
        }
    }
    public func resolve(_ shading: Shading) -> Shading { shading }
    public func resolveSymbol<ID: Hashable>(id: ID) -> ResolvedSymbol? {
        MainActor.assumeIsolated {
            guard let id = plainHash(id), let element = canvas.symbol(id) else { return nil }
            return ResolvedSymbol(element: element, size: element.measure(.unspecified))
        }
    }

    public func draw(_ text: ResolvedText, in rect: CGRect) {
        MainActor.assumeIsolated {
            let element = text.element()
            draw(element, CGRect(origin: rect.origin, size: element.measure(Proposal(rect.size))), Proposal(rect.size))
        }
    }
    public func draw(_ text: ResolvedText, at point: CGPoint, anchor: UnitPoint = .center) {
        MainActor.assumeIsolated {
            let element = text.element()
            draw(element, area(element.measure(.unspecified), point, anchor), .unspecified)
        }
    }
    public func draw(_ text: Text, in rect: CGRect) { draw(resolve(text), in: rect) }
    public func draw(_ text: Text, at point: CGPoint, anchor: UnitPoint = .center) {
        draw(resolve(text), at: point, anchor: anchor)
    }

    public func draw(_ image: ResolvedImage, in rect: CGRect, style: FillStyle = FillStyle()) {
        MainActor.assumeIsolated {
            draw(canvas.element(image.image.resizable().shaded(image.shading)), rect, Proposal(rect.size))
        }
    }
    public func draw(_ image: ResolvedImage, at point: CGPoint, anchor: UnitPoint = .center) {
        MainActor.assumeIsolated {
            let place = area(image.size, point, anchor).offsetBy(dx: -image.start.x, dy: -image.start.y)
            draw(
                canvas.element(image.image.shaded(image.shading)), CGRect(origin: place.origin, size: image.whole),
                .unspecified)
        }
    }
    public func draw(_ image: Image, in rect: CGRect, style: FillStyle = FillStyle()) {
        draw(resolve(image), in: rect, style: style)
    }
    public func draw(_ image: Image, at point: CGPoint, anchor: UnitPoint = .center) {
        draw(resolve(image), at: point, anchor: anchor)
    }

    public func draw(_ symbol: ResolvedSymbol, in rect: CGRect) {
        guard symbol.size.width > 0, symbol.size.height > 0 else { return }
        var context = self
        context.translateBy(x: rect.minX, y: rect.minY)
        context.scaleBy(x: rect.width / symbol.size.width, y: rect.height / symbol.size.height)
        context.draw(symbol, at: .zero, anchor: .topLeading)
    }
    public func draw(_ symbol: ResolvedSymbol, at point: CGPoint, anchor: UnitPoint = .center) {
        MainActor.assumeIsolated {
            // The parts of a symbol fade one by one, as separate shapes would.
            var context = self
            context.opacity = 1
            context.draw(symbol.element, area(symbol.size, point, anchor), .unspecified, partOpacity: opacity)
        }
    }

    private func area(_ size: CGSize, _ point: CGPoint, _ anchor: UnitPoint) -> CGRect {
        CGRect(
            origin: CGPoint(x: point.x - size.width * anchor.x, y: point.y - size.height * anchor.y), size: size)
    }
    @MainActor private func draw(
        _ element: LayoutElement, _ area: CGRect, _ proposal: Proposal, partOpacity: Double = 1
    ) {
        element.layout(area, proposal)
        let layer = canvas.layer()
        layer.look.transform.matrix = ProjectionTransform(transform).matrix
        element.emitAnchored(layer, .zero)
        // A symbol blends with what is on the canvas, so its mode goes around the filters and clips.
        let blend = layer.takeBlend()
        draw(canvas.copy(layer, partOpacity: partOpacity), blend: blend)
    }

    /// Draws with Core Graphics, in this context's coordinates.
    public func withCGContext(content: (CGContext) throws -> Void) rethrows {
        try MainActor.assumeIsolated {
            let pen = CGContext(size: canvas.size, scale: environment.displayScale)
            pen.concatenate(transform)
            try content(pen)
            if !pen.isEmpty { draw(canvas.layer(.image(ImageContents(pen.picture(isScalable: true))))) }
        }
    }
}

extension LayerSpec {
    /// How this blends as a whole, which it then no longer does by itself.
    fileprivate func takeBlend() -> Blend {
        var layer = self
        while layer.look.blend == .normal, layer.kids.count == 1 { layer = layer.kids[0] }
        defer { layer.look.blend = .normal }
        return layer.look.blend
    }
}

extension View {
    @ViewBuilder fileprivate func shaded(_ shading: GraphicsContext.Shading?) -> some View {
        let style = shading?.anyStyle
        env { if let style { $0.f.foreground = style.paint($0) } }
    }
}
