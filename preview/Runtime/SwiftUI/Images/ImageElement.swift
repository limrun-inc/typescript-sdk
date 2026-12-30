import Layers

final class ImageElement: LayoutElement {
    override func edge(_ top: Bool) -> EdgeKind { sym != nil && !i.resize ? .symbol : .box }
    let i: Image, f: Font
    private var sym: Symbol?, natural = CGSize.zero, asset: Assets.Manifest.Img?, url = "",
        picture: Picture?
    /// Where a symbol goes, unless it is resizable.
    private(set) var place: SymbolPlace?
    /// The symbol to draw, which is still the old one at the beginning of a change, and what effects make of it.
    private var shown: Symbol?, look: SymbolLook?
    private struct Change {
        var old: Symbol, new: Symbol, start = -1.0
        init(_ s: Symbol) { (old, new) = (s, s) }
    }
    init(_ c: _BuildContext, _ i: Image) {
        self.i = i
        f = c.env.resolvedFont
        super.init(c)
        switch i.src {
        case .symbol(let n):
            let s = Symbol.find(n, env, weight: f.face.weight)
            shown = s
            look = env.f.symbolLook
            if case .symbol = env.f.contentTransition.kind { replace(s, c.slot(0, Change(s))) }
            let room = s.place(f.size, scale: env.imageScale.k)
            sym = s
            place = room
            // A resizable symbol has no empty space around it.
            natural = i.resize ? room.ink.size : room.size
        case .asset(let n):
            if let a = Assets.m.images[n] {
                asset = a
                natural = CGSize(width: a.w, height: a.h)
                url = (env.colorScheme == .dark ? a.dark : nil) ?? a.light
            } else {
                Host.warn("Image \"\(n)\" is not in the asset catalog")
            }
        case .url(let u, let s):
            url = u
            natural = s
        case .picture(let p, let s):
            picture = p
            natural = s
        }
    }
    /// The old symbol shrinks to half its size, and the new one grows from there.
    private func replace(_ symbol: Symbol, _ change: Ref<Change>) {
        if change.v.new.drawing.name != symbol.drawing.name {
            (change.v.old, change.v.new) = (change.v.new, symbol)
            change.v.start = env.f.animation == nil ? -1 : LayerClock.now
        }
        let time = LayerClock.now - change.v.start
        guard change.v.start >= 0, time < 0.42 else { return }
        FrameClock.animate(isEndless: false)
        let isOld = time < 0.17
        if isOld { shown = change.v.old }
        let share = UnitCurve.easeInOut.value(at: isOld ? time / 0.17 : 1 - (time - 0.17) / 0.25)
        look = (look ?? SymbolLook()).with(SymbolLook(scale: 1 - share / 2))
    }
    override func compute(_ p: Proposal) -> CGSize {
        guard i.resize else { return natural }
        return CGSize(width: p.width ?? natural.width, height: p.height ?? natural.height)
    }
    override func passedV(_ a: VerticalAlignment, _ s: CGSize) -> CGFloat? {
        guard a.isBaseline, let place, !i.resize else { return nil }
        return s.height - place.drop
    }
    override func emit(_ d: LayerSpec, _ o: CGPoint) {
        let paint = ForegroundStyle().paint(env)
        if let s = shown, let place {
            guard frame.width > 0, frame.height > 0 else { return }
            var tint = paint
            if (i.symMode ?? env.f.symbolMode)?.n == 2, let c = multicolor { tint = .color(c.rgba(env)) }
            let layer = box(
                d, o, .symbol(s.drawing, tint.fill),
                rect: i.resize
                    ? s.drawn(in: place.ink, stretchedTo: frame)
                    : s.drawn(in: place.ink.offsetBy(dx: frame.minX, dy: frame.minY)))
            if let look {
                layer.look.opacity *= look.opacity
                layer.look.transform.scale = CGSize(width: look.scale, height: look.scale)
                layer.look.transform.move.width = look.shift * f.size
                layer.look.transform.angle = look.angle
            }
            return
        }
        if url.isEmpty, picture == nil {
            box(d, o, .fill(.rectangle, .color(Color.fill3.rgba(env))))
            return
        }
        var image = picture.map(ImageContents.init) ?? ImageContents(url: url)
        if i.mode == .template || (i.mode == nil && asset?.template == true) { image.tint = paint.fill }
        if i.tile { image.tile = natural }
        image.isPixelated = i.pixel
        box(d, o, .image(image))
    }
    private var multicolor: Color? {
        guard case .symbol(let n) = i.src else { return nil }
        return n.hasPrefix("sun") || n.contains("star")
            ? .yellow
            : n.contains("heart") || n.contains("xmark")
                ? .red : n.contains("checkmark") ? .green : n.contains("exclamationmark") ? .yellow : nil
    }
}
