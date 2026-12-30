/// Puts a view from UIKit between SwiftUI's.
@MainActor @preconcurrency public protocol UIViewRepresentable: _Primitive {
    associatedtype UIViewType: UIView
    associatedtype Coordinator = Void
    typealias Context = UIViewRepresentableContext<Self>

    func makeUIView(context: Context) -> UIViewType
    func updateUIView(_ uiView: UIViewType, context: Context)
    static func dismantleUIView(_ uiView: UIViewType, coordinator: Coordinator)
    func makeCoordinator() -> Coordinator
    func sizeThatFits(_ proposal: ProposedViewSize, uiView: UIViewType, context: Context) -> CGSize?
}

public struct UIViewRepresentableContext<Representable: UIViewRepresentable> {
    public let coordinator: Representable.Coordinator
    public internal(set) var transaction: Transaction
    public internal(set) var environment: EnvironmentValues
}

extension UIViewRepresentable where Coordinator == Void {
    public func makeCoordinator() {}
}

extension UIViewRepresentable {
    public static func dismantleUIView(_ uiView: UIViewType, coordinator: Coordinator) {}
    public func sizeThatFits(_ proposal: ProposedViewSize, uiView: UIViewType, context: Context) -> CGSize? { nil }

    public func _build(_ c: _BuildContext) -> [LayoutElement] {
        connect(self, c)
        let made = c.slot(0, nil as (view: UIViewType, coordinator: Coordinator)?)
        let context = Context(
            coordinator: made.v?.coordinator ?? makeCoordinator(),
            transaction: Transaction(animation: c.env.f.animation),
            environment: c.env)
        let view = made.v?.view ?? _updatingViews { makeUIView(context: context) }
        if made.v == nil {
            made.v = (view, context.coordinator)
            _updatingViews { UIWindow.shared.hold(view) }
            c.node.onRemove.append {
                view.removeFromSuperview()
                Self.dismantleUIView(view, coordinator: context.coordinator)
            }
        }
        _updatingViews { updateUIView(view, context: context) }
        return [UIViewElement(c, view) { sizeThatFits($0, uiView: view, context: context) }]
    }
}

final class UIViewElement: LayoutElement {
    let view: UIView, size: (ProposedViewSize) -> CGSize?
    let ctx: _BuildContext
    init(_ c: _BuildContext, _ view: UIView, size: @escaping (ProposedViewSize) -> CGSize?) {
        ctx = c
        self.view = view
        self.size = size
        super.init(c)
    }
    override func compute(_ p: Proposal) -> CGSize { hosting { wanted(p) } }
    private func wanted(_ p: Proposal) -> CGSize {
        if let size = size(ProposedViewSize(width: p.width, height: p.height)) { return size }
        let own = view.intrinsicContentSize
        return CGSize(
            width: length(p.width, own.width, view.hugging.across, view.resistance.across),
            height: length(p.height, own.height, view.hugging.down, view.resistance.down))
    }
    /// A view without a size of its own takes all there is. With nothing offered, a view takes its own size.
    private func length(
        _ offered: CGFloat?, _ own: CGFloat, _ hugging: UILayoutPriority, _ resistance: UILayoutPriority
    ) -> CGFloat {
        guard var length = offered, own >= 0 else { return offered ?? max(0, own) }
        if hugging.rawValue >= UILayoutPriority.defaultHigh.rawValue { length = min(length, own) }
        if resistance.rawValue >= UILayoutPriority.defaultHigh.rawValue { length = max(length, own) }
        return length
    }
    /// Runs what may ask views of SwiftUI inside for their size.
    private func hosting<T>(_ body: () -> T) -> T {
        let around = HostingView.place
        HostingView.place = self
        defer { HostingView.place = around }
        return body()
    }
    override func arrange(_ p: Proposal) {
        hosting {
            let hosts = _updatingViews {
                view.standing = (frame, SafeArea.current.clear)
                if view.frame.size != frame.size { view.frame = CGRect(origin: .zero, size: frame.size) }
                view.layoutIfNeeded()
                let grown = hosts().filter(\.hasNewSize)
                for host in grown { host.insideChanged() }
                if !grown.isEmpty { view.layoutIfNeeded() }
                return hosts()
            }
            for host in hosts { host.arrange() }
            kids = hosts.map(\.element)
        }
    }
    /// The view that scrolls from the top of the screen, which a navigation bar goes with.
    var mainScroller: UIScrollView? {
        func find(_ view: UIView, _ origin: CGPoint) -> UIScrollView? {
            guard !view.isHidden, origin.y <= 0, view.placed.width >= frame.width - 0.5 else { return nil }
            if let view = view as? UIScrollView { return view.isVertical ? view : nil }
            for kid in view.subviews {
                if let found = find(kid, CGPoint(x: origin.x + kid.placed.minX, y: origin.y + kid.placed.minY)) {
                    return found
                }
            }
            return nil
        }
        return find(view, .zero)
    }
    private func hosts() -> [HostingView] {
        func inside(_ view: UIView) -> [HostingView] {
            if view.isHidden { return [] }
            return ((view as? HostingView).map { [$0] } ?? []) + view.subviews.flatMap(inside)
        }
        return inside(view)
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        _updatingViews { add(view, to: d, at: CGRect(origin: frame.origin - o, size: frame.size)) }
    }
    /// Turns a view and all that is inside it into layers.
    private func add(_ view: UIView, to d: LayerSpec, at place: CGRect) {
        guard !view.isHidden else { return }
        (view as? MTKView)?.fit()
        let n = LayerSpec(view.number, place)
        let layer = view.layer
        let shape = layer.silhouette
        n.look.contents = view.backgroundColor.map { .fill(shape, .color($0.color.rgba(env))) } ?? .none
        n.look.opacity = Double(view.alpha)
        if let page = view as? WKWebView {
            // The browser shows the page behind the canvas, so the view is a hole in what the app draws.
            page.show(ground: view.backgroundColor?.color.rgba(env))
            n.look.contents = .fill(shape, .color(.black))
            n.look.blend = .destinationOut
        }
        // SwiftUI cuts nothing off, but what a view draws itself always ends at its edges.
        if view.clipsToBounds { n.look.clip = shape }
        if let mask = layer.mask { n.look.clip = mask.silhouette }
        let t = view.transform
        if !t.isIdentity {
            n.look.transform.move = CGSize(width: t.tx, height: t.ty)
            n.look.transform.angle = Double(atan2(t.b, t.a))
            let across = hypot(t.a, t.b)
            n.look.transform.scale = CGSize(width: across, height: across == 0 ? 0 : (t.a * t.d - t.b * t.c) / across)
        }
        if let film = (layer as? AVPlayerLayer)?.player?.page.view {
            // The view that has the film gets the touches.
            film.isUserInteractionEnabled = false
            film.frame = view.bounds
            add(film, to: n, at: view.bounds)
        }
        if layer.shadowOpacity > 0 {
            let color = (layer.shadowColor?.rgba ?? RGBA(0, 0, 0, 1)).faded(Double(layer.shadowOpacity))
            n.look.shadow = Shadow(color: color, blur: layer.shadowRadius, offset: layer.shadowOffset)
        }
        n.timing = env.f.animation?.timing
        n.recognizers = view.recognizers
        n.semantics = view.meaning
        if let press = view.press { n.react = { $0.pressed = press } }
        n.touchability =
            !view.isUserInteractionEnabled
            ? .off : n.recognizers.isEmpty && n.semantics == nil ? .normal : .solid
        d.add(n)
        // What is in a scroll view moves with its content, but its own border does not.
        var body = n
        if let component = view.component {
            component.appearance = Appearance(env)
            if view is UIScrollView {
                body = LayerSpec(view.number + 1000, CGRect(origin: .zero, size: view.placed.size))
                body.timing = n.timing
                n.add(body)
            }
            body.component = component
            if let scroller = view as? UIScrollView {
                scroller.header?.draw(body, CGPoint(x: frame.minX, y: frame.minY + scroller.adjustedContentInset.top))
            }
        }
        func inner(_ slot: Int, _ contents: Contents, _ place: CGRect) {
            let kid = LayerSpec(view.number + slot, place)
            kid.look.contents = contents
            kid.timing = n.timing
            n.add(kid)
        }
        for (i, picture) in layer.pictures.enumerated() { inner(3 + i, picture.0, picture.1) }
        if let emitter = layer as? CAEmitterLayer {
            for (particle, age) in emitter.shown(at: LayerClock.now) {
                let center = particle.center(age)
                let kid = LayerSpec(
                    view.number + 20 + particle.number,
                    CGRect(
                        x: center.x - particle.size.width / 2, y: center.y - particle.size.height / 2,
                        width: particle.size.width, height: particle.size.height))
                kid.look.contents = .image(particle.picture)
                kid.look.opacity = min(1, max(0, particle.alpha + particle.fading * age))
                let scale = max(0, particle.scale + particle.growth * age)
                kid.look.transform.scale = CGSize(width: scale, height: scale)
                kid.look.transform.angle = Double(particle.spin) * age
                n.add(kid)
            }
            if emitter.isGivingOff { FrameClock.animate(isEndless: true) }
        }
        if let (contents, place) = view.contents { inner(1, contents, place) }
        if let host = view as? HostingView { host.element.emitAnchored(body, host.shown.origin) }
        for kid in view.stacked { add(kid, to: body, at: kid.placed) }
        if layer.borderWidth > 0 {
            var line = Stroke(width: layer.borderWidth)
            line.isInside = true
            inner(
                2, .stroke(shape, .color(layer.borderColor?.rgba ?? RGBA(0, 0, 0, 1)), line),
                CGRect(origin: .zero, size: view.placed.size))
        }
    }
}
