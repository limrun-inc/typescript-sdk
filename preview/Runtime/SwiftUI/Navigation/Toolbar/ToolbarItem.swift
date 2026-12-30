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
        n.n.items.append((p, x, { $0.build(c) }))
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
        n.n.items.append((p, x, { $0.build(c) }))
    }
}

public struct ToolbarSpacer: ToolbarContent {
    let p: ToolbarItemPlacement
    public init(_ s: SpacerSizing = .flexible, placement: ToolbarItemPlacement = .automatic) { p = placement }
    public var body: Never { fatalError() }
    public func _items(_ x: _BuildContext, _ n: NavInfoBox) {
        if p.k == .bottom { n.n.items.append((p, x, { $0.build(Spacer()) })) }
    }
}

public enum SpacerSizing: Sendable { case fixed, flexible }
