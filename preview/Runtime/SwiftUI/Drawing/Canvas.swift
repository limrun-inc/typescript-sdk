import Layers

public enum ColorRenderingMode: Sendable, Hashable { case nonLinear, linear, extendedLinear }

/// Draws many things at once, without a view for each.
public struct Canvas<Symbols: View>: _Primitive {
    let renderer: (inout GraphicsContext, CGSize) -> Void, symbols: Symbols
    public init(
        opaque: Bool = false, colorMode: ColorRenderingMode = .nonLinear, rendersAsynchronously: Bool = false,
        renderer: @escaping (inout GraphicsContext, CGSize) -> Void, @ViewBuilder symbols: () -> Symbols
    ) {
        self.renderer = renderer
        self.symbols = symbols()
    }
    public func _build(_ c: _BuildContext) -> [LayoutElement] {
        [CanvasElement(c, renderer, symbols: c.build(symbols))]
    }
}

extension Canvas where Symbols == EmptyView {
    public init(
        opaque: Bool = false, colorMode: ColorRenderingMode = .nonLinear, rendersAsynchronously: Bool = false,
        renderer: @escaping (inout GraphicsContext, CGSize) -> Void
    ) {
        self.renderer = renderer
        symbols = EmptyView()
    }
}

final class CanvasElement: LayoutElement {
    let renderer: (inout GraphicsContext, CGSize) -> Void, canvas: CanvasPage
    init(
        _ c: _BuildContext, _ renderer: @escaping (inout GraphicsContext, CGSize) -> Void, symbols: [LayoutElement]
    ) {
        self.renderer = renderer
        canvas = CanvasPage(c, symbols)
        super.init(c)
    }
    override func compute(_ p: Proposal) -> CGSize { CGSize(width: p.width ?? 10, height: p.height ?? 10) }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        let page = box(d, o)
        page.look.clip = .rectangle
        page.touchability = .solid
        guard frame.width > 0, frame.height > 0 else { return }
        canvas.size = frame.size
        var context = GraphicsContext(environment: env, canvas: canvas, sheet: CanvasSheet(page, canvas))
        renderer(&context, frame.size)
    }
}

/// Makes the layers and views that one canvas needs.
@MainActor final class CanvasPage {
    private let c: _BuildContext, symbols: [LayoutElement]
    /// Names for layers, which stay the same from one frame to the next.
    private let nodes: Ref<[Int]>
    private var layers = 0, views = 0, usedComponents: Set<ObjectIdentifier> = []
    var size = CGSize.zero

    init(_ c: _BuildContext, _ symbols: [LayoutElement]) {
        self.c = c
        self.symbols = symbols
        nodes = c.slot(0, [])
    }
    private func name() -> Int {
        let place = layers.quotientAndRemainder(dividingBy: 1024)
        layers += 1
        if place.quotient == nodes.v.count { nodes.v.append(StateNode().id) }
        return nodes.v[place.quotient] * 1024 + place.remainder
    }
    /// A layer as large as the canvas.
    func layer(_ contents: Contents = .none) -> LayerSpec {
        let new = LayerSpec(name(), CGRect(origin: .zero, size: size))
        new.look.contents = contents
        return new
    }
    func element(_ view: some View) -> LayoutElement {
        views += 1
        return c.one(view, views)
    }
    func symbol(_ id: AnyHashable) -> LayoutElement? { symbols.first { $0.traits.tag == id } }

    /// The same picture in layers of its own. Nothing in it reacts or is read aloud.
    func copy(_ old: LayerSpec, partOpacity: Double = 1) -> LayerSpec {
        let new = LayerSpec(name())
        new.look = old.look
        new.mask = old.mask.map { copy($0) }
        if old.kids.isEmpty { new.look.opacity *= partOpacity }
        if let component = old.component, usedComponents.insert(ObjectIdentifier(component)).inserted {
            new.component = component
        }
        for kid in old.kids {
            new.hostIndex = kid.place
            new.add(copy(kid, partOpacity: partOpacity))
        }
        return new
    }
}

/// Where a context and its copies draw. Shapes that follow each other share a layer.
@MainActor final class CanvasSheet {
    let layer: LayerSpec
    private let canvas: CanvasPage
    private var marks: LayerSpec?
    init(_ layer: LayerSpec, _ canvas: CanvasPage) {
        self.layer = layer
        self.canvas = canvas
    }
    func add(_ mark: Mark) {
        if let marks, case .drawing(let before) = marks.look.contents {
            marks.look.contents = .none
            marks.look.contents = .drawing(before + [mark])
        } else {
            let new = canvas.layer(.drawing([mark]))
            layer.add(new)
            marks = new
        }
    }
    func add(_ new: LayerSpec) {
        layer.add(new)
        marks = nil
        // Things blend with what is on the canvas, never with what lies behind it.
        if new.look.blend != .normal { layer.look.isGroup = true }
    }
}
