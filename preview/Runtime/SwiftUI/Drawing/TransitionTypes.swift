// The transitions that have a type of their own. Each looks as `AnyTransition`'s of the same name.

extension Transition {
    public static var properties: TransitionProperties { TransitionProperties() }
    public var _any: AnyTransition { AnyTransition(self) }
    public func apply<V: View>(content: V, phase: TransitionPhase) -> some View {
        body(content: _TransitionContent { $0.build(content) }, phase: phase)
    }
    public func combined<T: Transition>(with other: T) -> CombinedTransition<Self, T> {
        .init(first: self, second: other)
    }
    public func animation(_ animation: Animation?) -> _AnimatedTransition<Self> {
        .init(transition: self, animation: animation)
    }
}

public struct IdentityTransition: Transition {
    public init() {}
    public func body(content: Content, phase: TransitionPhase) -> some View { content }
    public var _any: AnyTransition { .identity }
}
public struct OpacityTransition: Transition {
    public init() {}
    public func body(content: Content, phase: TransitionPhase) -> some View {
        content.opacity(phase.isIdentity ? 1 : 0)
    }
    public static var properties: TransitionProperties { TransitionProperties(hasMotion: false) }
}
public struct ScaleTransition: Transition {
    public var scale: Double, anchor: UnitPoint
    public init(_ scale: Double, anchor: UnitPoint = .center) { (self.scale, self.anchor) = (scale, anchor) }
    public func body(content: Content, phase: TransitionPhase) -> some View {
        content.scaleEffect(phase.isIdentity ? 1 : max(0.001, scale), anchor: anchor)
    }
}
public struct OffsetTransition: Transition {
    public var offset: CGSize
    public init(_ offset: CGSize) { self.offset = offset }
    public func body(content: Content, phase: TransitionPhase) -> some View {
        content.offset(phase.isIdentity ? .zero : offset)
    }
}
public struct BlurReplaceTransition: Transition {
    public struct Configuration: Equatable, Sendable {
        let isUpUp: Bool
        public static let downUp = Self(isUpUp: false), upUp = Self(isUpUp: true)
    }
    public var configuration: Configuration
    public init(configuration: Configuration) { self.configuration = configuration }
    public func body(content: Content, phase: TransitionPhase) -> some View {
        content.blur(radius: phase.isIdentity ? 0 : 8).opacity(phase.isIdentity ? 1 : 0)
    }
}

// How far these move depends on the size of the view, which a modifier cannot say.
public struct SlideTransition: Transition {
    public init() {}
    public func body(content: Content, phase: TransitionPhase) -> some View { content }
    public var _any: AnyTransition { .slide }
}
public struct MoveTransition: Transition {
    public var edge: Edge
    public init(edge: Edge) { self.edge = edge }
    public func body(content: Content, phase: TransitionPhase) -> some View { content }
    public var _any: AnyTransition { .move(edge: edge) }
}
public struct PushTransition: Transition {
    public var edge: Edge
    public init(edge: Edge) { self.edge = edge }
    public func body(content: Content, phase: TransitionPhase) -> some View { content }
    public var _any: AnyTransition { .push(from: edge) }
}

public struct AsymmetricTransition<Insertion: Transition, Removal: Transition>: Transition {
    public var insertion: Insertion, removal: Removal
    public init(insertion: Insertion, removal: Removal) { (self.insertion, self.removal) = (insertion, removal) }
    public func body(content: Content, phase: TransitionPhase) -> some View {
        if phase == .didDisappear {
            removal.apply(content: content, phase: phase)
        } else {
            insertion.apply(content: content, phase: phase)
        }
    }
    public var _any: AnyTransition { .asymmetric(insertion: insertion._any, removal: removal._any) }
}
public struct CombinedTransition<First: Transition, Second: Transition>: Transition {
    let first: First, second: Second
    public func body(content: Content, phase: TransitionPhase) -> some View {
        second.apply(content: first.apply(content: content, phase: phase), phase: phase)
    }
    public var _any: AnyTransition { first._any.combined(with: second._any) }
}
public struct _AnimatedTransition<Base: Transition>: Transition {
    let transition: Base, animation: Animation?
    public func body(content: Content, phase: TransitionPhase) -> some View {
        transition.body(content: content, phase: phase)
    }
    public var _any: AnyTransition { transition._any.animation(animation) }
}

extension Transition where Self == BlurReplaceTransition {
    public static var blurReplace: Self { BlurReplaceTransition(configuration: .downUp) }
    public static func blurReplace(_ configuration: BlurReplaceTransition.Configuration) -> Self {
        BlurReplaceTransition(configuration: configuration)
    }
}
extension Transition {
    public static func asymmetric<A: Transition, B: Transition>(insertion: A, removal: B) -> Self
    where Self == AsymmetricTransition<A, B> { AsymmetricTransition(insertion: insertion, removal: removal) }
}

extension View {
    @_disfavoredOverload public func transition<T: Transition>(_ transition: T) -> some View {
        self.transition(transition._any)
    }
}
