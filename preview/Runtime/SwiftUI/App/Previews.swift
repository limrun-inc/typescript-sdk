/// A `#Preview` or `PreviewProvider` found by the compiler.
public struct _Preview {
    let name: String, make: @MainActor () -> AnyView
    public init(_ n: String, _ m: @escaping @MainActor () -> AnyView) {
        name = n
        make = m
    }
}

nonisolated(unsafe) public var _previews: [_Preview] = []

@MainActor public func _previewView<V: View>(@ViewBuilder _ f: () -> V) -> AnyView { AnyView(f()) }

/// Entry point when a project has previews but no `@main` app.
@MainActor public func _runPreviews() { _start(nil) }

@MainActor @preconcurrency public protocol PreviewProvider {
    associatedtype Previews: View
    @ViewBuilder static var previews: Previews { get }
}

/// Puts something around previews, such as a store with example data that they share.
@MainActor @preconcurrency public protocol PreviewModifier {
    associatedtype Context = Void
    associatedtype Body: View
    typealias Content = PreviewModifierContent
    static func makeSharedContext() async throws -> Context
    @ViewBuilder func body(content: Content, context: Context) -> Body
}
extension PreviewModifier where Context == Void { public static func makeSharedContext() async throws {} }
public struct PreviewModifierContent: View {
    let body_: AnyView
    public var body: some View { body_ }
}
/// What to show a preview with. The page decides about sizes and the orientation, so those change nothing.
public struct PreviewTrait<T> {
    let change: @MainActor (AnyView) -> AnyView
    @MainActor @preconcurrency public static func modifier(_ modifier: some PreviewModifier) -> Self {
        Self { AnyView(ModifiedPreview(modifier: modifier, content: $0)) }
    }
}
extension PreviewTrait where T == Preview.ViewTraits {
    private static var unchanged: Self { Self { $0 } }
    public static var defaultLayout: Self { unchanged }
    public static var sizeThatFitsLayout: Self { unchanged }
    public static func fixedLayout(width: CGFloat, height: CGFloat) -> Self { unchanged }
    public static var portrait: Self { unchanged }
    public static var portraitUpsideDown: Self { unchanged }
    public static var landscapeLeft: Self { unchanged }
    public static var landscapeRight: Self { unchanged }
}
/// The names that Apple's previews have. The compiler replaces `#Preview` itself.
public enum Preview { public enum ViewTraits {} }
@MainActor private var contexts: [ObjectIdentifier: Any] = [:]
private struct ModifiedPreview<M: PreviewModifier>: View {
    let modifier: M, content: AnyView
    @State private var isReady = false
    var body: some View {
        if let context = contexts[ObjectIdentifier(M.self)] as? M.Context {
            modifier.body(content: PreviewModifierContent(body_: content), context: context)
        } else {
            Color.clear.task {
                do {
                    contexts[ObjectIdentifier(M.self)] = try await M.makeSharedContext()
                    isReady = true
                } catch { Host.warn("The context of the preview could not be made: \(error)") }
            }
        }
    }
}
@MainActor public func _previewed(_ view: AnyView, _ traits: PreviewTrait<Preview.ViewTraits>...) -> AnyView {
    traits.reduce(view) { $1.change($0) }
}
