public struct ToolbarItemPlacement: Sendable {
    enum K { case leading, trailing, principal, bottom, confirm, cancel, keyboard, status }
    let k: K
    public static let automatic = Self(k: .trailing), topBarLeading = Self(k: .leading),
        topBarTrailing = Self(k: .trailing), navigationBarLeading = Self(k: .leading),
        navigationBarTrailing = Self(k: .trailing), principal = Self(k: .principal), bottomBar = Self(k: .bottom),
        confirmationAction = Self(k: .confirm), cancellationAction = Self(k: .cancel),
        primaryAction = Self(k: .trailing), secondaryAction = Self(k: .trailing),
        destructiveAction = Self(k: .trailing), navigation = Self(k: .leading), status = Self(k: .bottom),
        keyboard = Self(k: .keyboard), title = Self(k: .principal), largeTitle = Self(k: .principal)
}

public struct ToolbarItem<Content: View>: ToolbarContent {
    let p: ToolbarItemPlacement, c: Content
    public init(placement: ToolbarItemPlacement = .automatic, @ViewBuilder content: () -> Content) {
        p = placement
        c = content()
    }
    public init(id: String, placement: ToolbarItemPlacement = .automatic, @ViewBuilder content: () -> Content) {
        p = placement
        c = content()
    }
    public var body: Never { fatalError() }
    public func _items(_ x: _BuildContext, _ n: NavInfoBox) {
        let c = c
        n.n.items.append(BarItem(placement: p, context: x) { $0.build(c) })
    }
}

public struct ToolbarItemGroup<Content: View>: ToolbarContent {
    let p: ToolbarItemPlacement, c: Content
    public init(placement: ToolbarItemPlacement = .automatic, @ViewBuilder content: () -> Content) {
        p = placement
        c = content()
    }
    public var body: Never { fatalError() }
    public func _items(_ x: _BuildContext, _ n: NavInfoBox) {
        let c = c
        n.n.items.append(BarItem(placement: p, context: x) { $0.build(c) })
    }
}

/// Parts the glass of its neighbours. A flexible one also pushes them apart, in the bar at the bottom.
public struct ToolbarSpacer: ToolbarContent {
    let p: ToolbarItemPlacement, sizing: SpacerSizing
    public init(_ s: SpacerSizing = .flexible, placement: ToolbarItemPlacement = .automatic) {
        p = placement
        sizing = s
    }
    public var body: Never { fatalError() }
    public func _items(_ x: _BuildContext, _ n: NavInfoBox) {
        let pushes = p.k == .bottom && sizing == .flexible
        n.n.items.append(BarItem(placement: p, context: x, make: { pushes ? $0.build(Spacer()) : [] }, isSpacer: true))
    }
}

public enum SpacerSizing: Sendable { case fixed, flexible }
