/// What a view of a chart is for, which decides its place.
enum ChartPart {
    case whole, plot
    /// A label below or above the plot: next to its line, or in the middle of the room between two.
    case xLabel(from: Double, to: Double?, isAtTop: Bool)
    /// A label beside the plot, or on the line inside it.
    case yLabel(Double, AxisMarkPosition.Kind)
    case title(isX: Bool, AnnotationPosition, HorizontalAlignment)
    case legend(AnnotationPosition)
}
struct ChartPartKey: LayoutValueKey { static let defaultValue = ChartPart.whole }

/// Gives the plot the room that its labels, titles and legend leave.
struct ChartLayout: Layout {
    /// Between the plot and the labels, and between those and the legend.
    static let gap: CGFloat = 4
    /// Between two lines below a chart: the labels, and what is around their text.
    static func labelRoom(_ height: CGFloat) -> CGFloat { height > 0 ? height.rounded(.up) + gap : 0 }
    let legendSpacing: CGFloat?

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Void) -> CGSize {
        proposal.replacingUnspecifiedDimensions(by: CGSize(width: 300, height: 200))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void) {
        var room = bounds
        var (top, bottom, left, right) = (CGFloat.zero, CGFloat.zero, CGFloat.zero, CGFloat.zero)
        let parts = subviews.map { ($0, $0[ChartPartKey.self]) }
        // From the outside in: the legend, the titles, the labels.
        for (view, part) in parts {
            guard case .legend(let position) = part else { continue }
            if position.x != 0 {
                let size = view.sizeThatFits(.unspecified)
                let space = size.width + (legendSpacing ?? 8)
                if position.x < 0 { room.origin.x += space }
                room.size.width -= space
                view.place(
                    at: CGPoint(x: position.x < 0 ? bounds.minX : bounds.maxX - size.width, y: bounds.minY),
                    proposal: ProposedViewSize(size))
            } else {
                let size = view.sizeThatFits(ProposedViewSize(width: bounds.width, height: nil))
                let isAbove = position.y < 0 && position.x == 0 && legendIsAbove(position)
                if isAbove { room.origin.y += size.height + (legendSpacing ?? Self.gap) }
                room.size.height -= size.height + (legendSpacing ?? Self.gap)
                view.place(
                    at: CGPoint(x: bounds.minX, y: isAbove ? bounds.minY : bounds.maxY - size.height),
                    proposal: ProposedViewSize(width: bounds.width, height: size.height))
            }
        }
        for (view, part) in parts {
            guard case .title(let isX, let position, let alignment) = part else { continue }
            let size = view.sizeThatFits(.unspecified)
            // The title of the y axis is above the plot unless the app puts it beside it.
            let isBelow = isX ? position.y >= 0 || !legendIsAbove(position) : position.y > 0
            let x =
                alignment == .leading
                ? room.minX : alignment == .center ? room.midX - size.width / 2 : room.maxX - size.width
            view.place(at: CGPoint(x: x, y: isBelow ? room.maxY - size.height : room.minY), proposal: .unspecified)
            if !isBelow { room.origin.y += size.height + 8 }
            room.size.height -= size.height + 8
        }
        for (view, part) in parts {
            let size: CGSize
            switch part {
            case .xLabel(_, _, let isAtTop):
                size = view.sizeThatFits(.unspecified)
                if isAtTop {
                    top = max(top, Self.labelRoom(size.height))
                } else {
                    bottom = max(bottom, Self.labelRoom(size.height))
                }
            case .yLabel(_, let side) where side != .automatic:
                size = view.sizeThatFits(.unspecified)
                if side == .leading {
                    left = max(left, Self.labelRoom(size.width))
                } else {
                    right = max(right, Self.labelRoom(size.width))
                }
            default: break
            }
        }
        let plot = CGRect(
            x: room.minX + left, y: room.minY + top, width: max(0, room.width - left - right),
            height: max(0, room.height - top - bottom))
        for (i, (view, part)) in parts.enumerated() {
            switch part {
            case .whole: view.place(at: bounds.origin, proposal: ProposedViewSize(bounds.size))
            case .plot: view.place(at: plot.origin, proposal: ProposedViewSize(plot.size))
            case .xLabel(let from, let to, let isAtTop):
                let start = plot.minX + CGFloat(from) * plot.width
                let size = view.sizeThatFits(.unspecified)
                let y = isAtTop ? plot.minY - bottomGap - size.height : plot.maxY + bottomGap
                if let to {
                    let width = CGFloat(to - from) * plot.width
                    view.place(
                        at: CGPoint(x: start + width / 2, y: y), anchor: .top,
                        proposal: ProposedViewSize(width: max(width, 1), height: nil))
                } else {
                    // A label is as wide as the room up to the next one, and the last one shows only if it fits.
                    var next = bounds.maxX
                    if i + 1 < parts.count, case .xLabel(let following, nil, _) = parts[i + 1].1 {
                        next = plot.minX + CGFloat(following) * plot.width
                    } else if start + Self.gap + size.width > bounds.maxX + 0.5 {
                        next = start
                    }
                    let width = next - start - Self.gap
                    view.place(
                        at: width > 4 ? CGPoint(x: start + Self.gap, y: y) : CGPoint(x: -10_000, y: y),
                        proposal: ProposedViewSize(width: max(1, width), height: nil))
                }
            case .yLabel(let part, let side):
                let y = plot.minY + CGFloat(part) * plot.height
                let size = view.sizeThatFits(.unspecified)
                let x =
                    switch side {
                    case .leading: plot.minX - Self.gap - size.width
                    case .automatic: plot.minX + Self.gap
                    default: plot.maxX + Self.gap
                    }
                view.place(at: CGPoint(x: x, y: y), anchor: .leading, proposal: .unspecified)
            case .title, .legend: break
            }
        }
    }
    private var bottomGap: CGFloat { 14.0 / 3 }
    private func legendIsAbove(_ position: AnnotationPosition) -> Bool { !position.isAutomatic && position.y < 0 }
}
