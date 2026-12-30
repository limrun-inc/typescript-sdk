@MainActor @preconcurrency public protocol Scene {
    associatedtype Body: Scene
    @SceneBuilder @MainActor @preconcurrency var body: Body { get }
    func _scene(_ c: _BuildContext) -> [LayoutElement]?
}

extension Never: Scene {}

extension Scene {
    public func _scene(_ c: _BuildContext) -> [LayoutElement]? {
        connect(self, c)
        return body._scene(c.child(.at(0), Body.self))
    }
    public func commands<T>(content: () -> T) -> some Scene { self }
    public func defaultSize(width: CGFloat, height: CGFloat) -> some Scene { self }
    public func environment<V>(_ kp: WritableKeyPath<EnvironmentValues, V>, _ v: V) -> some Scene {
        _EnvScene(s: self) { $0[keyPath: kp] = v }
    }
    public func environment<T: AnyObject & Observable>(_ o: T?) -> some Scene {
        _EnvScene(s: self) { $0.objects[ObjectIdentifier(T.self)] = o }
    }
    public func environmentObject<T: ObservableObject>(_ o: T) -> some Scene {
        _EnvScene(s: self) { $0.objects[ObjectIdentifier(T.self)] = o }
    }
    public func onChange<V: Equatable>(of v: V, initial: Bool = false, _ f: @escaping (V, V) -> Void) -> some Scene {
        _BuiltScene { c in
            c.watch(v, initial: initial, f)
            return self._scene(c.child(.at(0), Self.self))
        }
    }
    public func onChange<V: Equatable>(of v: V, initial: Bool = false, _ f: @escaping () -> Void) -> some Scene {
        onChange(of: v, initial: initial) { _, _ in f() }
    }
    @_disfavoredOverload public func onChange<V: Equatable>(of v: V, perform f: @escaping (V) -> Void) -> some Scene {
        onChange(of: v) { _, new in f(new) }
    }
    public func windowResizability(_ r: WindowResizability) -> some Scene { self }
}

public enum WindowResizability: Sendable { case automatic, contentSize, contentMinSize }

private struct _BuiltScene: Scene {
    let make: @MainActor (_BuildContext) -> [LayoutElement]?
    var body: Never { fatalError() }
    func _scene(_ c: _BuildContext) -> [LayoutElement]? { make(c) }
}

struct _EnvScene<S: Scene>: Scene {
    let s: S, f: (inout EnvironmentValues) -> Void
    init(s: S, _ f: @escaping (inout EnvironmentValues) -> Void) {
        self.s = s
        self.f = f
    }
    var body: Never { fatalError() }
    func _scene(_ c: _BuildContext) -> [LayoutElement]? {
        var x = c.child(.at(0), S.self)
        f(&x.env)
        return s._scene(x)
    }
}

extension _BuildContext {
    /// Windows open as the app comes to the front.
    fileprivate func window(_ content: some View) -> [LayoutElement] {
        Session.shared.phase == .background ? [] : build(content)
    }
}

public struct WindowGroup<Content: View>: Scene {
    let c: Content
    public init(@ViewBuilder content: () -> Content) { c = content() }
    public init(_ t: LocalizedStringKey, id: String = "", @ViewBuilder content: () -> Content) { c = content() }
    public init(id: String, @ViewBuilder content: () -> Content) { c = content() }
    public var body: Never { fatalError() }
    public func _scene(_ x: _BuildContext) -> [LayoutElement]? { x.window(c) }
}

public struct Window<Content: View>: Scene {
    let c: Content
    public init(_ t: LocalizedStringKey, id: String, @ViewBuilder content: () -> Content) { c = content() }
    public var body: Never { fatalError() }
    public func _scene(_ x: _BuildContext) -> [LayoutElement]? { x.window(c) }
}

public struct Settings<Content: View>: Scene {
    public init(@ViewBuilder content: () -> Content) {}
    public var body: Never { fatalError() }
    public func _scene(_ x: _BuildContext) -> [LayoutElement]? { nil }
}

public struct _SceneTuple: Scene {
    let a: [any Scene]
    public var body: Never { fatalError() }
    public func _scene(_ c: _BuildContext) -> [LayoutElement]? {
        for (i, s) in a.enumerated() {
            func go<S: Scene>(_ s: S) -> [LayoutElement]? { s._scene(c.child(.at(i), S.self)) }
            if let r = go(s) { return r }
        }
        return nil
    }
}

extension Optional: Scene where Wrapped: Scene {
    public var body: Never { fatalError() }
    public func _scene(_ c: _BuildContext) -> [LayoutElement]? { self?._scene(c) }
}

@resultBuilder @MainActor @preconcurrency public enum SceneBuilder {
    public static func buildExpression<S: Scene>(_ s: S) -> S { s }
    public static func buildBlock<S: Scene>(_ s: S) -> S { s }
    @_disfavoredOverload public static func buildBlock<each S: Scene>(_ s: repeat each S) -> _SceneTuple {
        var a: [any Scene] = []
        repeat a.append(each s)
        return .init(a: a)
    }
    public static func buildIf<S: Scene>(_ s: S?) -> S? { s }
}
