/// Makes a view draggable. A list has the whole row lifted that the view is in.
@MainActor protocol DragLifting: AnyObject {
    var isInRow: Bool { get set }
    /// Whether what it lifted has left its place.
    var isAway: Bool { get }
    func attach(to layer: LayerSpec, plate: RGBA)
}

/// Values a view passes up to its container.
struct Traits {
    var priority = 0.0, z = 0.0
    var tag: AnyHashable?, implicitTag = false
    /// The names in `Session.scrollTargets` that lead to this view.
    var anchors: [AnyHashable] = []
    var tab: ((_BuildContext) -> [LayoutElement])?, badge: String?, tabRole = false
    var rowInsets: EdgeInsets?, rowBackground: ((_BuildContext) -> [LayoutElement])?, hideSeparator = false,
        separatorTint: Color?,
        delete: (() -> Void)?,
        move: ((Int) -> Void)?
    /// What makes the view draggable, and what takes things that are dropped before it in a list, as which row.
    var drag: (any DragLifting)?, insertion: (RowInsertion, index: Int)?
    var swipe: [(HorizontalEdge, Bool, (_BuildContext) -> [LayoutElement])] = []
    /// Whether the views in this layout are the ones a scroll view stops at, and whether this is such a view.
    var scrollTargets = false, isScrollTarget = false
    /// The name to scroll to this view by.
    var scrollID: AnyHashable?
    var disclosure = false, section: SectionElement?, columns: Int?, columnAlignment: HorizontalAlignment?,
        spacer = false
    var hGuides: [(HorizontalAlignment, (ViewDimensions) -> CGFloat)] = [],
        vGuides: [(VerticalAlignment, (ViewDimensions) -> CGFloat)] = []
    var layout: [ObjectIdentifier: Any] = [:]
    var container = ContainerValues(), sectionPart: (section: Int, part: SectionConfiguration.Part)?
}

/// A node of one render's layout tree.
@MainActor public class LayoutElement {
    let domID: Int
    var env: EnvironmentValues
    var kids: [LayoutElement] = []
    var traits = Traits()
    var prefs: [PreferenceHooks] = []
    /// Builds this element again in another environment, for containers that take their content apart.
    var again: ((EnvironmentValues) -> LayoutElement?)?
    /// Placement in screen coordinates.
    var frame = CGRect.zero
    private var cache: [(Proposal, CGSize)] = []

    init(_ c: _BuildContext, _ slot: Int = 0) {
        domID = c.node.id * 1024 + slot * 32
        env = c.env
    }

    /// Takes a single child, whose traits stay visible to the container.
    func adopt(_ e: LayoutElement) {
        kids = [e]
        traits = e.traits
        traits.hGuides = []
        traits.vGuides = []
        traits.anchors = []
    }

    final func measure(_ p: Proposal) -> CGSize {
        for c in cache where c.0 == p { return c.1 }
        let s = compute(p)
        cache.append((p, s))
        return s
    }
    func dropCache() {
        cache = []
        for k in kids { k.dropCache() }
    }
    func compute(_ p: Proposal) -> CGSize { kids.first?.measure(p) ?? .zero }
    final func layout(_ r: CGRect, _ p: Proposal) {
        frame = r
        arrange(p)
    }
    func arrange(_ p: Proposal) { for k in kids { k.layout(frame, p) } }
    /// Default draws nothing and passes through to the children.
    func emit(_ d: LayerSpec, _ o: CGPoint) { emitKids(d, o) }
    final func emitKids(_ d: LayerSpec, _ o: CGPoint) {
        if kids.count > 1, kids.contains(where: { $0.traits.z != 0 }) {
            for k in kids.enumerated().sorted(by: {
                ($0.element.traits.z, $0.offset) < ($1.element.traits.z, $1.offset)
            }) { k.element.emitAnchored(d, o) }
        } else {
            for k in kids { k.emitAnchored(d, o) }
        }
    }
    /// Views reachable by ScrollViewReader get an element of their own.
    final func emitAnchored(_ d: LayerSpec, _ o: CGPoint) {
        if !traits.anchors.isEmpty { emit(box(d, o, slot: 31), frame.origin) } else { emit(d, o) }
    }
    /// IDs for extra layers beyond an element's own 32.
    final func extra(_ i: Int) -> Int {
        let b =
            Session.shared.extras[domID]
            ?? {
                let n = StateNode().id
                Session.shared.extras[domID] = n
                return n
            }()
        return b * 1024 + i
    }
    /// What a stack sees at this element's top or bottom when it picks default spacing.
    func edge(_ top: Bool) -> EdgeKind { .box }
    final func only(_ top: Bool) -> EdgeKind { kids.count == 1 ? kids[0].edge(top) : .box }
    var pointerOff: Bool { false }

    /// Adds a layer with this element's frame. `o` is where the layer around it starts.
    @discardableResult final func box(
        _ d: LayerSpec, _ o: CGPoint, _ contents: Contents = .none, slot: Int = 0, rect: CGRect? = nil
    ) -> LayerSpec {
        let r = rect ?? frame
        let n = LayerSpec(domID + slot, r.offsetBy(dx: -o.x, dy: -o.y))
        n.look.contents = contents
        n.timing = env.f.animation?.timing
        d.add(n)
        return n
    }

    /// What this view answers about itself. Its own guides are told what its content says.
    func dims(_ s: CGSize, withOwnGuides own: Bool = false) -> ViewDimensions {
        ViewDimensions(e: self, own: own, width: s.width, height: s.height)
    }
    final func hGuide(_ a: HorizontalAlignment, _ s: CGSize) -> CGFloat { dims(s, withOwnGuides: true)[a] }
    final func vGuide(_ a: VerticalAlignment, _ s: CGSize) -> CGFloat { dims(s, withOwnGuides: true)[a] }
    /// A guide that the app gave this view or what is in it. Nil leaves the usual one.
    final func explicitH(_ a: HorizontalAlignment, _ s: CGSize) -> CGFloat? {
        traits.hGuides.first { $0.0 == a }?.1(dims(s)) ?? passedH(a, s)
    }
    final func explicitV(_ a: VerticalAlignment, _ s: CGSize) -> CGFloat? {
        traits.vGuides.first { $0.0 == a }?.1(dims(s)) ?? passedV(a, s)
    }
    /// The guides of the only view in this one, as in Specs/Layout/AlignmentGuides.md.
    func passedH(_ a: HorizontalAlignment, _ s: CGSize) -> CGFloat? {
        kids.count == 1 ? kids[0].explicitH(a, s) : nil
    }
    func passedV(_ a: VerticalAlignment, _ s: CGSize) -> CGFloat? {
        kids.count == 1 ? kids[0].explicitV(a, s) : nil
    }
    /// Where a view of size `s` starts in a space of size `outer`.
    final func start(of k: LayoutElement, _ s: CGSize, in outer: CGSize, _ a: Alignment) -> CGPoint {
        CGPoint(
            x: outer.width * a.horizontal.frac - k.hGuide(a.horizontal, s),
            y: a.vertical.isBaseline ? 0 : outer.height * a.vertical.frac - k.vGuide(a.vertical, s))
    }
    func place(_ k: LayoutElement, _ s: CGSize, in r: CGRect, _ a: Alignment, _ p: Proposal) {
        let start = start(of: k, s, in: r.size, a)
        k.layout(CGRect(origin: CGPoint(x: r.minX + start.x, y: r.minY + start.y), size: s), p)
    }
}

extension CGFloat {
    func clamp(_ lo: CGFloat?, _ hi: CGFloat?) -> CGFloat {
        Swift.min(Swift.max(self, lo ?? -.infinity), hi ?? .infinity)
    }
}
