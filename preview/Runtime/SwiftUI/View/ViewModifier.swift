@MainActor @preconcurrency public protocol ViewModifier {
    associatedtype Body: View
    typealias Content = _ViewModifier_Content<Self>
    @ViewBuilder @MainActor @preconcurrency func body(content: Content) -> Body
    @MainActor func _build<V: View>(_ content: V, _ ctx: _BuildContext) -> [LayoutElement]
}

extension ViewModifier {
    public func _build<V: View>(_ content: V, _ ctx: _BuildContext) -> [LayoutElement] {
        ctx.build(body(content: .init(f: { $0.build(content) })))
    }
}

public struct _ViewModifier_Content<M>: _Primitive {
    let f: (_BuildContext) -> [LayoutElement]
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] { f(ctx) }
}

public struct ModifiedContent<Content, Modifier> {
    public var content: Content, modifier: Modifier
    public init(content: Content, modifier: Modifier) {
        self.content = content
        self.modifier = modifier
    }
}

extension ModifiedContent: View where Content: View, Modifier: ViewModifier {
    public var body: Never { fatalError() }
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] {
        connect(modifier, ctx)
        return modifier._build(content, ctx)
    }
}

public struct EmptyModifier: ViewModifier {
    public init() {}
    public func body(content: Content) -> some View { content }
}

/// Changes the environment of its content.
public struct _EnvView<C: View>: _Primitive {
    let content: C
    let f: (inout EnvironmentValues) -> Void
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] { ctx.build(content, 0, env: f) }
}

/// Wraps each element of its content.
public struct _WrapView<C: View>: _Primitive {
    let content: C
    let f: (_BuildContext, LayoutElement) -> LayoutElement
    public func _build(_ ctx: _BuildContext) -> [LayoutElement] {
        let e = ctx.build(content)
        if e.count == 1 { return [f(ctx, e[0])] }
        return e.enumerated().map { i, e in
            let place = ctx.child(.at(100 + i), LayoutElement.self)
            let again = e.again
            let new = f(place, e)
            new.again = again.map { again in
                { env in again(env).map { f(_BuildContext(node: place.node, env: env), $0) } }
            }
            return new
        }
    }
}

extension View {
    public func modifier<M>(_ m: M) -> ModifiedContent<Self, M> { .init(content: self, modifier: m) }

    func env(_ f: @escaping (inout EnvironmentValues) -> Void) -> _EnvView<Self> { .init(content: self, f: f) }

    func wrap(_ f: @escaping (_BuildContext, LayoutElement) -> LayoutElement) -> _WrapView<Self> {
        .init(content: self, f: f)
    }

    func trait(_ f: @escaping (inout Traits) -> Void) -> _WrapView<Self> {
        wrap { _, e in
            f(&e.traits)
            return e
        }
    }
}

extension ViewModifier {
    /// Animates what this modifier does, and not the view that it is on.
    public func animation(_ animation: Animation?) -> some ViewModifier { transaction { $0.animation = animation } }
    public func transaction(_ change: @escaping (inout Transaction) -> Void) -> some ViewModifier {
        _ModifierWithTransaction(modifier: self, change: change)
    }
}
struct _ModifierWithTransaction<Modifier: ViewModifier>: ViewModifier {
    let modifier: Modifier, change: (inout Transaction) -> Void
    func body(content: Content) -> some View {
        Built { c in
            let outside = c.env.f.animation
            let inside = PlaceholderContentView(view: content) { $0.f.animation = outside }
            return c.build(inside.modifier(modifier).transaction(change))
        }
    }
}
/// What `onAppear` and `onDisappear` are made of. Some packages use it directly.
public struct _AppearanceActionModifier: ViewModifier {
    let appear: (() -> Void)?, disappear: (() -> Void)?
    public init(appear: (() -> Void)? = nil, disappear: (() -> Void)? = nil) {
        (self.appear, self.disappear) = (appear, disappear)
    }
    public func body(content: Content) -> some View {
        content.onAppear(perform: appear).onDisappear(perform: disappear)
    }
}

/// A modifier that looks at the environment first.
@MainActor @preconcurrency public protocol EnvironmentalModifier: ViewModifier where Body == Never {
    associatedtype ResolvedModifier: ViewModifier
    func resolve(in environment: EnvironmentValues) -> ResolvedModifier
}
extension EnvironmentalModifier {
    public func body(content: Content) -> Never { fatalError("\(Self.self) has no body") }
    public func _build<V: View>(_ content: V, _ ctx: _BuildContext) -> [LayoutElement] {
        ctx.build(ModifiedContent<V, ResolvedModifier>(content: content, modifier: resolve(in: ctx.env)))
    }
}
