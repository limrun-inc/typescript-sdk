import Components
import Layers

/// What goes from one view to another.
struct DragCargo {
    /// The thing itself, for a view that takes this type.
    let item: Any?
    let provider: NSItemProvider
}

private final class DragSource: DragLifting {
    let dragging: Dragging, isAway: Bool
    var isInRow = false
    init(_ dragging: Dragging, _ isAway: Bool) {
        self.dragging = dragging
        self.isAway = isAway
    }
    func attach(to d: LayerSpec, plate: RGBA) {
        dragging.plate = plate
        let layer = Ref<Responder?>(nil)
        d.recognizers += dragging.recognizers { layer.v?.layer }
        let react = d.react
        d.react = {
            react?($0)
            layer.v = $0
        }
    }
}

extension View {
    public func draggable<T: Transferable>(_ payload: @autoclosure @escaping () -> T) -> some View {
        dragged(EmptyView?.none) {
            let item = payload()
            return DragCargo(item: item, provider: NSItemProvider(object: item))
        }
    }
    public func draggable<T: Transferable, V: View>(
        _ payload: @autoclosure @escaping () -> T, @ViewBuilder preview: () -> V
    ) -> some View {
        dragged(preview()) {
            let item = payload()
            return DragCargo(item: item, provider: NSItemProvider(object: item))
        }
    }
    public func onDrag(_ data: @escaping () -> NSItemProvider) -> some View {
        dragged(EmptyView?.none) {
            let provider = data()
            return DragCargo(item: provider.object, provider: provider)
        }
    }
    public func onDrag<V: View>(_ data: @escaping () -> NSItemProvider, @ViewBuilder preview: () -> V) -> some View {
        dragged(preview()) {
            let provider = data()
            return DragCargo(item: provider.object, provider: provider)
        }
    }

    private func dragged<V: View>(_ preview: V?, _ cargo: @escaping () -> DragCargo) -> some View {
        wrap { c, e in
            let (isUp, isAway) = (c.local(0, false), c.local(1, false))
            let dragging = c.slot(2, Dragging()).v
            dragging.cargo = cargo
            dragging.lifted = { isUp.wrappedValue = true }
            dragging.left = { isAway.wrappedValue = true }
            dragging.over = {
                isUp.wrappedValue = false
                isAway.wrappedValue = false
            }
            let source = DragSource(dragging, isAway.wrappedValue)
            let x = EffectElement(c, e)
            if c.env.isEnabled {
                x.traits.drag = source
                x.setup = { d, x in
                    if !source.isInRow { source.attach(to: d, plate: Color.systemBackground.rgba(x.env)) }
                }
            }
            if isUp.wrappedValue {
                Session.shared.presentations.append(
                    Presentation(ctx: c.child(.at(61), Dragging.self)) { c in
                        DraggingElement(c, dragging, preview.map { c.one($0, 1) })
                    })
            }
            return x
        }
    }
}

/// Holds what is dragged, in front of everything else.
private final class DraggingElement: LayoutElement {
    let dragging: Dragging
    init(_ c: _BuildContext, _ dragging: Dragging, _ preview: LayoutElement?) {
        self.dragging = dragging
        super.init(c)
        kids = preview.map { [$0] } ?? []
    }
    override func arrange(_ p: Proposal) {
        guard let preview = kids.first else { return dragging.ownSize = nil }
        let size = preview.measure(.unspecified)
        dragging.ownSize = size
        preview.layout(CGRect(origin: frame.origin, size: size), .unspecified)
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        let n = box(d, o)
        n.component = dragging
        // It disappears by itself.
        n.exit = { _ in }
        emitKids(n, frame.origin)
    }
}

// MARK: Dropping

extension View {
    /// `action` gets what was dropped and where in the view.
    public func dropDestination<T: Transferable>(
        for type: T.Type = T.self, action: @escaping ([T], CGPoint) -> Bool,
        isTargeted: @escaping (Bool) -> Void = { _ in }
    ) -> some View {
        taking(
            { $0.item is T }, isTargeted: isTargeted,
            dropped: { cargo, place in if let item = cargo.item as? T { _ = action([item], place) } })
    }
    public func onDrop(
        of types: [UTType], isTargeted: Binding<Bool>?, perform action: @escaping ([NSItemProvider]) -> Bool
    ) -> some View { onDrop(of: types, isTargeted: isTargeted) { providers, _ in action(providers) } }
    public func onDrop(
        of types: [UTType], isTargeted: Binding<Bool>?, perform action: @escaping ([NSItemProvider], CGPoint) -> Bool
    ) -> some View {
        taking(
            { $0.conforms(to: types) }, isTargeted: { isTargeted?.wrappedValue = $0 },
            dropped: { cargo, place in _ = action([cargo.provider], place) })
    }
    public func onDrop(of types: [UTType], delegate: any DropDelegate) -> some View {
        let isIn = Ref(false)
        func info(_ cargo: DragCargo, _ place: CGPoint) -> DropInfo {
            DropInfo(location: place, providers: [cargo.provider])
        }
        return taking(
            { $0.conforms(to: types) && delegate.validateDrop(info: info($0, .zero)) }, isTargeted: { _ in },
            moved: { cargo, place, isNew in
                if isNew { delegate.dropEntered(info: info(cargo, place)) }
                switch delegate.dropUpdated(info: info(cargo, place))?.operation {
                case .copy, nil: return .copies
                case .move: return .moves
                case .cancel, .forbidden: return .refuses
                }
            },
            left: { delegate.dropExited(info: info($0, .zero)) },
            dropped: { _ = delegate.performDrop(info: info($0, $1)) })
    }

    private func taking(
        _ accepts: @escaping (DragCargo) -> Bool, isTargeted: @escaping (Bool) -> Void,
        moved: @escaping (DragCargo, CGPoint, _ isNew: Bool) -> DropTarget.Answer = { _, _, _ in .copies },
        left: @escaping (DragCargo) -> Void = { _ in }, dropped: @escaping (DragCargo, CGPoint) -> Void
    ) -> some View {
        wrap { c, e in
            let x = EffectElement(c, e)
            guard c.env.isEnabled else { return x }
            let over = c.slot(0, DragCargo?.none)
            x.setup = { d, _ in
                d.react = {
                    $0.drop = DropTarget(
                        accepts: { ($0 as? DragCargo).map(accepts) ?? false },
                        moved: { cargo, place in
                            guard let cargo = cargo as? DragCargo else { return .refuses }
                            let isNew = over.v == nil
                            over.v = cargo
                            if isNew { isTargeted(true) }
                            return moved(cargo, place, isNew)
                        },
                        left: {
                            guard let cargo = over.v else { return }
                            over.v = nil
                            isTargeted(false)
                            left(cargo)
                        },
                        dropped: { cargo, place in
                            over.v = nil
                            isTargeted(false)
                            (cargo as? DragCargo).map { dropped($0, place) }
                        })
                }
            }
            return x
        }
    }
}

extension DragCargo {
    func conforms(to types: [UTType]) -> Bool {
        types.contains { provider.hasItemConformingToTypeIdentifier($0.identifier) }
    }
}

extension ForEach where Content: View {
    /// `action` gets what was dropped between the rows of a list, and before which row.
    public func dropDestination<T: Transferable>(
        for type: T.Type = T.self, action: @escaping ([T], Int) -> Void
    ) -> ForEach {
        inserting({ $0.item is T }) { cargo, index in if let item = cargo.item as? T { action([item], index) } }
    }
    public func onInsert(of types: [UTType], perform action: @escaping (Int, [NSItemProvider]) -> Void) -> ForEach {
        inserting({ $0.conforms(to: types) }) { cargo, index in action(index, [cargo.provider]) }
    }
    private func inserting(
        _ accepts: @escaping (DragCargo) -> Bool, _ action: @escaping (DragCargo, Int) -> Void
    ) -> ForEach {
        var new = self
        new.insertion = RowInsertion(
            accepts: { ($0 as? DragCargo).map(accepts) ?? false },
            insert: { cargo, index in (cargo as? DragCargo).map { action($0, index) } })
        return new
    }
}

public enum DropOperation: Sendable { case cancel, forbidden, copy, move }

public struct DropProposal: Sendable {
    public let operation: DropOperation
    public init(operation: DropOperation) { self.operation = operation }
}

public struct DropInfo {
    public let location: CGPoint
    let providers: [NSItemProvider]
    public func hasItemsConforming(to types: [UTType]) -> Bool { !itemProviders(for: types).isEmpty }
    public func itemProviders(for types: [UTType]) -> [NSItemProvider] {
        providers.filter { provider in
            types.contains { provider.hasItemConformingToTypeIdentifier($0.identifier) }
        }
    }
}

@MainActor public protocol DropDelegate {
    func validateDrop(info: DropInfo) -> Bool
    func performDrop(info: DropInfo) -> Bool
    func dropEntered(info: DropInfo)
    func dropUpdated(info: DropInfo) -> DropProposal?
    func dropExited(info: DropInfo)
}
extension DropDelegate {
    public func validateDrop(info: DropInfo) -> Bool { true }
    public func dropEntered(info: DropInfo) {}
    public func dropUpdated(info: DropInfo) -> DropProposal? { nil }
    public func dropExited(info: DropInfo) {}
}
