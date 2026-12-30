import Components
import Graphics

/// A bubble that points at what opened it. Specs/Presentation/Popover.md has the measurements.
@MainActor struct Bubble {
    private static let arrow = CGSize(width: 30, height: 13), margin: CGFloat = 10
    let frame: CGRect
    private let tip: CGPoint, isAbove: Bool

    /// Above the source when there is room, otherwise below it.
    init(_ size: CGSize, at source: CGRect, in screen: CGRect) {
        let insets = Session.shared.insets
        isAbove = source.minY - Self.arrow.height - size.height >= screen.minY + insets.top
        let left = screen.minX + insets.leading + Self.margin
        let right = screen.maxX - insets.trailing - Self.margin - size.width
        frame = CGRect(
            x: max(left, min(right, source.midX - size.width / 2)),
            y: isAbove
                ? source.minY - Self.arrow.height - size.height : source.maxY + Self.arrow.height,
            width: size.width, height: size.height)
        tip = CGPoint(
            x: max(frame.minX + 40, min(frame.maxX - 40, source.midX)), y: isAbove ? source.minY : source.maxY)
    }

    func show(_ p: PresentationElement, _ d: LayerSpec, _ o: CGPoint, _ env: EnvironmentValues) -> LayerSpec {
        let (w, h) = (Self.arrow.width, Self.arrow.height)
        let (base, end): (CGFloat, CGFloat) = isAbove ? (0, h) : (h, 0)
        let shape = Outline([
            .move(CGPoint(x: 0, y: base)), .line(CGPoint(x: w / 2 - 2, y: end)),
            .quad(CGPoint(x: w / 2 + 2, y: end), control: CGPoint(x: w / 2, y: end)),
            .line(CGPoint(x: w, y: base)), .close,
        ])
        let n = p.show(d, o, frame, env, .thick, .rounded(34))
        let pointer = p.box(
            d, o, .fill(.outline(shape, evenOdd: false), .color(Color(0xFFFFFF, 0x2C2C2E).rgba(env))), slot: 4,
            rect: CGRect(x: tip.x - w / 2, y: isAbove ? tip.y - h : tip.y, width: w, height: h))
        for layer in [n, pointer] {
            layer.timing = Session.shared.transaction?.timing
            layer.enter = { $0.opacity = 0 }
            layer.exit = layer.enter
        }
        return n
    }
}

@MainActor func popoverLayer(
    _ c: _BuildContext, at: Ref<CGRect>, close: @escaping () -> Void,
    _ make: @escaping (_BuildContext) -> [LayoutElement]
) -> Presentation {
    Presentation(ctx: c) { c in
        var x = c.child(.at(0), Bubble.self)
        x.env = c.env.presented
        x.env.f.elevated = true
        x.env.f.hSize = .compact
        x.env.f.dismiss = DismissAction(f: close, presented: true)
        let content = ZElement(x, .center, make(x), slot: 11)
        let p = PresentationElement(c, content, .dialog)
        var bubble: Bubble?
        p.put = { p in
            let room = Proposal(width: min(400, p.frame.width - 40), height: p.frame.height - 120)
            let z = content.measure(room)
            let made = Bubble(CGSize(width: z.width, height: max(68, z.height)), at: at.v, in: p.frame)
            bubble = made
            SafeArea.current = SafeArea(container: made.frame, insets: .init())
            content.layout(
                CGRect(
                    x: made.frame.minX, y: made.frame.midY - z.height / 2, width: z.width, height: z.height), room)
        }
        p.draw = { p, d, o in
            guard let bubble else { return }
            p.scrim(d, o, isDark: false, close)
            content.emit(bubble.show(p, d, o, x.env), bubble.frame.origin)
        }
        return p
    }
}
