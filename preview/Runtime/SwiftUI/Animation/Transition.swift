@MainActor @preconcurrency public protocol Transition {
    associatedtype Body: View
    typealias Content = _TransitionContent
    @ViewBuilder func body(content: Content, phase: TransitionPhase) -> Body
    static var properties: TransitionProperties { get }
    var _any: AnyTransition { get }
}

public struct _TransitionContent: _Primitive {
    let f: (_BuildContext) -> [LayoutElement]
    public func _build(_ c: _BuildContext) -> [LayoutElement] { f(c) }
}

public enum TransitionPhase: Hashable, Sendable {
    case willAppear, identity, didDisappear
    public var isIdentity: Bool { self == .identity }
    public var value: Double { self == .willAppear ? -1 : self == .identity ? 0 : 1 }
}

public struct TransitionProperties: Sendable {
    public var hasMotion: Bool
    public init(hasMotion: Bool = true) { self.hasMotion = hasMotion }
}

public struct AnyTransition {
    typealias Change = LayerSpec.Change
    /// What makes the view look as it does before it appears, and after it is gone. Modifiers need to be built to tell.
    var enter: @MainActor (_BuildContext) -> Change, exit: @MainActor (_BuildContext) -> Change
    var anim: Animation?
    init(_ enter: @escaping Change, _ exit: Change? = nil) {
        self.enter = { _ in enter }
        self.exit = { _ in exit ?? enter }
    }
    init(
        enter: @escaping @MainActor (_BuildContext) -> Change, exit: @escaping @MainActor (_BuildContext) -> Change
    ) { (self.enter, self.exit) = (enter, exit) }
    nonisolated(unsafe) public static let identity = AnyTransition { _ in },
        opacity = AnyTransition { $0.opacity = 0 },
        scale = scale(scale: 0),
        slide = AnyTransition({ $0.transform.shift.width -= 1 }, { $0.transform.shift.width += 1 })
    public static var blurReplace: AnyTransition {
        AnyTransition {
            $0.filters.append(.blur(8))
            $0.opacity = 0
        }
    }
    public static var symbolEffect: AnyTransition { .opacity }
    public static func scale(scale: CGFloat, anchor: UnitPoint = .center) -> Self {
        .init {
            $0.transform.anchor = anchor.point
            $0.transform.scale.width *= max(0.001, scale)
            $0.transform.scale.height *= max(0.001, scale)
        }
    }
    public static func move(edge: Edge) -> Self {
        .init {
            switch edge {
            case .top: $0.transform.shift.height -= 1
            case .bottom: $0.transform.shift.height += 1
            case .leading: $0.transform.shift.width -= 1
            case .trailing: $0.transform.shift.width += 1
            }
        }
    }
    public static func push(from e: Edge) -> Self {
        let o: [Edge: Edge] = [.top: .bottom, .bottom: .top, .leading: .trailing, .trailing: .leading]
        return .asymmetric(
            insertion: move(edge: e).combined(with: .opacity), removal: move(edge: o[e]!).combined(with: .opacity))
    }
    public static func offset(x: CGFloat = 0, y: CGFloat = 0) -> Self {
        .init {
            $0.transform.move.width += x
            $0.transform.move.height += y
        }
    }
    public static func offset(_ s: CGSize) -> Self { offset(x: s.width, y: s.height) }
    public static func asymmetric(insertion a: Self, removal b: Self) -> Self {
        var t = a
        t.exit = b.exit
        return t
    }
    public func combined(with o: Self) -> Self {
        let me = self
        var t = self
        t.enter = { c in
            let (first, second) = (me.enter(c), o.enter(c))
            return {
                first(&$0)
                second(&$0)
            }
        }
        t.exit = { c in
            let (first, second) = (me.exit(c), o.exit(c))
            return {
                first(&$0)
                second(&$0)
            }
        }
        return t
    }
    public func animation(_ a: Animation?) -> Self {
        var t = self
        t.anim = a
        return t
    }
}

/// How a text or a symbol becomes another. Specified in Specs/Text/ChangingText.md.
public struct ContentTransition: Sendable {
    enum Kind: Sendable { case identity, fade, numeric(countsDown: Bool), value(Double), symbol }
    let kind: Kind
    public static let identity = Self(kind: .identity), opacity = Self(kind: .fade), interpolate = Self(kind: .fade),
        symbolEffect = Self(kind: .symbol)
    public static func numericText(countsDown: Bool = false) -> Self { Self(kind: .numeric(countsDown: countsDown)) }
    public static func numericText(value: Double) -> Self { Self(kind: .value(value)) }
}
extension View {
    public func contentTransition(_ transition: ContentTransition) -> some View {
        env { $0.f.contentTransition = transition }
    }
}
