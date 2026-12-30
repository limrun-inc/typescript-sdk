public protocol LayoutValueKey {
    associatedtype Value
    static var defaultValue: Value { get }
}

public struct LayoutProperties {
    public init() {}
    public var stackOrientation: Axis?
}

public struct LayoutSubview: Equatable {
    let e: LayoutElement
    public static func == (a: Self, b: Self) -> Bool { a.e === b.e }
    public func sizeThatFits(_ p: ProposedViewSize) -> CGSize { MainActor.assumeIsolated { e.measure(p) } }
    public func dimensions(in p: ProposedViewSize) -> ViewDimensions {
        MainActor.assumeIsolated { e.dims(e.measure(p), withOwnGuides: true) }
    }
    public var priority: Double { MainActor.assumeIsolated { e.traits.priority } }
    public var spacing: ViewSpacing { .init() }
    public subscript<K: LayoutValueKey>(k: K.Type) -> K.Value {
        MainActor.assumeIsolated { e.traits.layout[ObjectIdentifier(k)] } as? K.Value ?? K.defaultValue
    }
    public func place(at p: CGPoint, anchor: UnitPoint = .topLeading, proposal: ProposedViewSize) {
        MainActor.assumeIsolated {
            let s = e.measure(proposal)
            e.layout(
                CGRect(x: p.x - s.width * anchor.x, y: p.y - s.height * anchor.y, width: s.width, height: s.height),
                proposal)
        }
    }
}

public struct LayoutSubviews: RandomAccessCollection {
    let a: [LayoutSubview]
    public var startIndex: Int { 0 }
    public var endIndex: Int { a.count }
    public subscript(i: Int) -> LayoutSubview { a[i] }
}

public protocol Layout: Animatable {
    associatedtype Cache = Void
    typealias Subviews = LayoutSubviews
    static var layoutProperties: LayoutProperties { get }
    func makeCache(subviews: Subviews) -> Cache
    func updateCache(_ cache: inout Cache, subviews: Subviews)
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) -> CGSize
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache)
}

extension Layout where Cache == Void { public func makeCache(subviews: Subviews) {} }

extension Layout {
    public static var layoutProperties: LayoutProperties { .init() }
    public func updateCache(_ cache: inout Cache, subviews: Subviews) { cache = makeCache(subviews: subviews) }
    @MainActor public func callAsFunction<V: View>(@ViewBuilder _ c: () -> V) -> some View {
        let v = c()
        let l = self
        return Built { x in [CustomLayoutElement(x, l, x.build(v))] }
    }
}

final class CustomLayoutElement<L: Layout>: LayoutElement {
    let l: L
    var cache: L.Cache?
    init(_ c: _BuildContext, _ l: L, _ k: [LayoutElement]) {
        self.l = l
        super.init(c)
        kids = k
    }
    private var subs: LayoutSubviews { .init(a: kids.map(LayoutSubview.init)) }
    override func compute(_ p: Proposal) -> CGSize {
        var c = cache ?? l.makeCache(subviews: subs)
        let s = l.sizeThatFits(proposal: p, subviews: subs, cache: &c)
        cache = c
        return s
    }
    override func arrange(_ p: Proposal) {
        for k in kids {
            let s = k.measure(.unspecified)
            k.layout(
                CGRect(x: frame.midX - s.width / 2, y: frame.midY - s.height / 2, width: s.width, height: s.height),
                .unspecified)
        }
        var c = cache ?? l.makeCache(subviews: subs)
        l.placeSubviews(in: frame, proposal: p, subviews: subs, cache: &c)
        cache = c
    }
}
