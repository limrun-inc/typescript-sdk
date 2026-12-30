import Components

/// What a screen puts into its bars. Specified in Specs/Navigation/Toolbars.md.
struct BarItem {
    let placement: ToolbarItemPlacement, context: _BuildContext, make: (_BuildContext) -> [LayoutElement]
    /// Its neighbours do not share their glass.
    var isSpacer = false
    var hasGlass = true
}

/// The pieces of glass in a bar, each around the neighbours that share it.
@MainActor struct ToolbarGroups {
    /// The bar at the top or at the bottom.
    struct Measures {
        /// How far the glass reaches around its items, and what is between two of them.
        let rim: CGFloat, gap: CGFloat
        /// The smallest item, and what is beside a text that has a piece of glass for itself, or shares one.
        let smallest: CGFloat, alone: CGFloat, shared: CGFloat
        static let top = Self(rim: 4, gap: 16, smallest: 36, alone: 12, shared: 7),
            bottom = Self(rim: 5, gap: 14, smallest: 38, alone: 11, shared: 8)
    }
    let context: _BuildContext, measures: Measures, look: (inout EnvironmentValues) -> Void

    private struct Piece {
        var items: [LayoutElement] = [], fill: RGBA?, hasGlass = true, isSpacer = false
    }

    func row(_ items: [BarItem]) -> LayoutElement? {
        var pieces: [Piece] = []
        var isOpen = false
        for item in items {
            if item.isSpacer { isOpen = false }
            for element in build(item) {
                if element.traits.spacer {
                    pieces.append(Piece(items: [element], isSpacer: true))
                    isOpen = false
                    continue
                }
                let button = buttons(element).first
                let isApart = button?.isProminent == true || !item.hasGlass
                if isOpen, !isApart {
                    pieces[pieces.count - 1].items.append(element)
                } else {
                    pieces.append(Piece(items: [element], fill: button?.barFill, hasGlass: item.hasGlass))
                }
                isOpen = !isApart
            }
        }
        guard !pieces.isEmpty else { return nil }
        let shown = pieces.enumerated().map { $1.isSpacer ? $1.items[0] : glass($1, context.child(.at($0), Self.self)) }
        return shown.count == 1 ? shown[0] : StackElement(context, .horizontal, spacing: 12, shown, slot: 1)
    }

    private func build(_ item: BarItem) -> [LayoutElement] {
        var c = item.context
        look(&c.env)
        guard item.placement.k == .confirm else { return item.make(c) }
        c.env.f.font = .system(.body, weight: .semibold)
        let shown = Session.shared.presentations.count
        let elements = item.make(c)
        // An icon that confirms is filled. A text is only bolder.
        guard elements.contains(where: { !buttons($0).isEmpty }), !elements.contains(where: holdsText) else {
            return elements
        }
        Session.shared.presentations.removeLast(Session.shared.presentations.count - shown)
        c.env.f.buttonStyle = BorderedProminentButtonStyle()
        return item.make(c)
    }

    private func glass(_ piece: Piece, _ c: _BuildContext) -> LayoutElement {
        var c = c
        look(&c.env)
        let isAlone = piece.items.count == 1
        let cells = piece.items.enumerated().map { n, item -> LayoutElement in
            let c = c.child(.at(n), LayoutElement.self)
            let found = buttons(item)
            let button = found.count == 1 ? found[0] : nil
            // Text that is no button has no space beside it.
            let isWide = holdsText(item) && !found.isEmpty
            let side = isAlone ? isWide ? measures.alone : 0 : measures.shared
            let cell = FlexFrameElement(c, slot: 1)
            cell.minW = measures.smallest
            cell.minH = measures.smallest
            cell.adopt(
                PaddingElement(
                    c, EdgeInsets(top: 0, leading: side, bottom: 0, trailing: side), item, slot: 2))
            let rim = measures.rim
            let edges = EdgeInsets(
                top: rim, leading: n == 0 ? rim : measures.gap / 2, bottom: rim,
                trailing: n == piece.items.count - 1 ? rim : measures.gap / 2)
            guard let button else { return PaddingElement(c, edges, cell, slot: 3) }
            // The whole cell is the button, not only the icon in it.
            button.isPressedOutside = true
            let pressed = EffectElement(c, cell, slot: 4)
            pressed.setup = { d, _ in
                button.makeButton(d)
                d.dimTint(c.env)
            }
            return PaddingElement(c, edges, pressed, slot: 3)
        }
        let row = StackElement(c, .horizontal, spacing: 0, cells, slot: 1)
        guard piece.hasGlass else { return row }
        return ComponentElement(c, [row], slot: 2) {
            GlassPanel()
        } _: { panel in
            panel.style = piece.fill.map { .custom(SystemGlass.regular(panel.appearance, tint: $0)) } ?? .bar
        }
    }

    private func buttons(_ e: LayoutElement) -> [ButtonElement] {
        if let e = e as? ButtonElement { [e] } else { e.kids.flatMap(buttons) }
    }
}
