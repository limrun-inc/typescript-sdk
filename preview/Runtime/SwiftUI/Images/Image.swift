public struct Image: Equatable, @unchecked Sendable {
    public enum Scale: Hashable, CaseIterable, Sendable {
        case small, medium, large
        var k: CGFloat { self == .small ? 0.79 : self == .medium ? 1 : 1.29 }
    }
    public enum TemplateRenderingMode: Hashable, Sendable { case template, original }
    public enum Interpolation: Hashable, Sendable { case none, low, medium, high }
    public enum ResizingMode: Hashable, Sendable { case tile, stretch }
    enum Src: Equatable { case symbol(String), asset(String), url(String, CGSize), picture(Picture, CGSize) }
    let src: Src
    var resize = false, mode: TemplateRenderingMode?, pixel = false, tile = false, symMode: SymbolRenderingMode?
    init(src: Src) { self.src = src }
    public init(systemName: String) { src = .symbol(systemName) }
    public init(systemName: String, variableValue: Double?) { src = .symbol(systemName) }
    public init(_ name: String, bundle: Bundle? = nil) { src = .asset(Assets.name(name, bundle)) }
    public init(_ name: String, bundle: Bundle? = nil, label: Text) { src = .asset(Assets.name(name, bundle)) }
    public init(decorative name: String, bundle: Bundle? = nil) { src = .asset(Assets.name(name, bundle)) }
    public init(_ r: ImageResource) { src = .asset(r.name) }
    public func resizable(capInsets: EdgeInsets = EdgeInsets(), resizingMode: ResizingMode = .stretch) -> Image {
        var i = self
        i.resize = true
        i.tile = resizingMode == .tile
        return i
    }
    public func renderingMode(_ m: TemplateRenderingMode?) -> Image {
        var i = self
        i.mode = m
        return i
    }
    public func interpolation(_ i: Interpolation) -> Image {
        var x = self
        x.pixel = i == .none
        return x
    }
    public func antialiased(_ on: Bool) -> Image { self }
    public func symbolRenderingMode(_ m: SymbolRenderingMode?) -> Image {
        var i = self
        i.symMode = m
        return i
    }

    /// The image as a part of a line of text.
    @MainActor func run(_ e: EnvironmentValues, _ f: Font) -> TextRun? {
        guard case .symbol(let n) = src else {
            Host.warn("Only symbols are shown inside a text so far, no other images")
            return nil
        }
        let s = Symbol.find(n, e, weight: f.face.weight)
        let place = s.place(f.size, scale: e.imageScale.k)
        var run = TextRun("\u{FFFC}", f.face)
        run.symbol = .init(
            s.drawing, size: place.size, ink: s.drawn(in: place.ink), drop: place.drop)
        return run
    }
}

extension Image: View {
    public var body: Never { fatalError() }
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] { [ImageElement(ctx, self)] }
}
