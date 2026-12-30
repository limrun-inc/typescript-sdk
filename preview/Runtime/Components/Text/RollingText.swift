import Foundation
import Graphics
import Layers

/// Text whose letters roll up or down when they change, like a counter. Specified in Specs/Text/ChangingText.md.
@MainActor package final class RollingText: Component {
    package var text: TextContents?, countsDown = false
    @MainActor fileprivate struct Letter {
        var run: TextRun, size: CGSize, spot: CGPoint
        /// The outer layer moves and the inner one fades, each at its own pace.
        var mover = Layer(), face = Layer()
        func isSame(as other: Letter) -> Bool { run.text == other.run.text && run.face == other.run.face }
        /// Where the layer goes. `above` is in heights of the font.
        func frame(above: CGFloat = 0) -> CGRect {
            CGRect(origin: CGPoint(x: spot.x, y: spot.y - above * run.face.size), size: size)
        }
        func place(_ text: TextContents, _ timing: Timing? = nil) {
            let layout = TextLayout(
                [run], width: .infinity, lineHeight: run.face.lineHeight, textHeight: run.face.lineHeight,
                ascent: run.face.ascent)
            var contents = TextContents(layout, fill: text.fill, scale: text.scale)
            contents.isOnPixels = false
            mover.update(timing) { $0.frame = frame() }
            face.update(timing) {
                $0.frame.size = size
                $0.contents = .text(contents)
            }
            mover.setSublayers([face])
        }
    }
    /// At rest the text is one layer. While it rolls, each letter has its own, which screen readers do not read.
    private let whole = Layer(), holder = Layer(), silence = Responder()
    private var letters: [Letter] = [], end: Double?

    override package init() {
        super.init()
        var hidden = Semantics()
        hidden.isHidden = true
        silence.semantics = hidden
        silence.attach(to: holder)
        layer.setSublayers([holder])
        holder.setSublayers([whole])
    }

    override package func layout(_ timing: Timing?) {
        guard let text else { return }
        let old = letters
        var new = spell(text)
        let isSame = old.count == new.count && zip(old, new).allSatisfy { $0.isSame(as: $1) }
        holder.update { $0.frame.size = size }
        whole.update(isSame ? timing : nil) {
            $0.frame.size = size
            $0.contents = .text(text)
        }
        if !old.isEmpty, !isSame, let timing {
            roll(from: old, to: &new, timing)
        } else if end == nil {
            // The letters wait where they are for the next change.
            for letter in new { letter.place(text) }
        } else {
            for (i, letter) in old.enumerated() where i < new.count {
                (new[i].mover, new[i].face) = (letter.mover, letter.face)
                new[i].place(text, timing)
            }
            if !isSame { rest() }
        }
        letters = new
        var semantics = Semantics(.text)
        semantics.value = text.layout.runs.map(\.text).joined()
        responder.semantics = semantics
    }

    private func roll(from old: [Letter], to new: inout [Letter], _ timing: Timing) {
        guard let text else { return }
        let start = zip(old, new).prefix { $0.isSame(as: $1) }.count
        let rest = zip(old[start...].reversed(), new[start...].reversed()).prefix { $0.isSame(as: $1) }.count
        for i in 0..<start { (new[i].mover, new[i].face) = (old[i].mover, old[i].face) }
        for i in 0..<rest {
            let (from, to) = (old[old.count - 1 - i], new.count - 1 - i)
            (new[to].mover, new[to].face) = (from.mover, from.face)
        }
        let leaving = old[start..<(old.count - rest)]
        let coming = start..<(new.count - rest)
        for (i, letter) in new.enumerated() { letter.place(text, coming.contains(i) ? nil : timing) }

        if end == nil { holder.setSublayers(old.map(\.mover)) }
        let way: CGFloat = countsDown ? -0.43 : 0.43
        let turns = Self.turns(leaving.map(\.midX) + new[coming].map(\.midX))
        for (letter, turn) in zip(leaving, turns) {
            var last = letter.mover.properties
            last.frame = letter.frame(above: way)
            letter.face.update(Self.fade.after(turn), letter.vanish)
            holder.remove(letter.mover, leavingAs: last, Self.move.after(turn))
        }
        holder.setSublayers(new.map(\.mover))
        for (letter, turn) in zip(new[coming], turns.dropFirst(leaving.count)) {
            letter.mover.update { $0.frame = letter.frame(above: -way) }
            letter.mover.update(Self.move.after(turn)) { $0.frame = letter.frame() }
            letter.face.update(nil, letter.vanish)
            letter.face.update(Self.fade.after(turn)) {
                ($0.opacity, $0.transform, $0.filters) = (1, .identity, [])
            }
        }
        let over = LayerClock.now + max(timing.total, Self.move.total + (turns.max() ?? 0))
        end = over
        layer.onFrame = { [weak self] _ in
            guard let self, LayerClock.isPast(over) else { return .moves }
            self.rest()
            return .still
        }
    }
    private func rest() {
        end = nil
        holder.setSublayers([whole])
    }
    private static let move = Timing.spring(0.42, bounce: 0.44), fade = Timing.spring(0.355, bounce: 0)

    /// When each letter begins. Those at the same place begin together, and the last a sixth of a second after the first.
    private static func turns(_ places: [CGFloat]) -> [Double] {
        var steps: [CGFloat] = []
        for x in places.sorted() where steps.last.map({ x - $0 > 4 }) ?? true { steps.append(x) }
        return places.map { x in
            let step = steps.lastIndex { $0 <= x } ?? 0
            return steps.count > 1 ? Double(step) / Double(steps.count - 1) / 6 : 0
        }
    }

    // MARK: Letters

    private func spell(_ text: TextContents) -> [Letter] {
        let (all, scale) = (text.layout, text.scale)
        var letters: [Letter] = []
        for line in all.lines {
            let left = all.offset(of: line, in: size.width / max(scale, 0.001), alignment: text.alignment)
            for piece in line.pieces {
                let run = all.runs[piece.run]
                func add(_ part: TextRun, _ x: CGFloat, _ width: CGFloat) {
                    let top = line.baseline - part.face.ascent
                    letters.append(
                        Letter(
                            run: part, size: CGSize(width: width * scale, height: part.face.lineHeight * scale),
                            spot: CGPoint(x: (left + piece.x + x) * scale, y: top * scale)))
                }
                if run.symbol != nil {
                    add(run, 0, piece.width)
                    continue
                }
                var before = ""
                var x: CGFloat = 0
                for letter in piece.text {
                    before.append(letter)
                    let end = TextMeasuring.width(before, run.face)
                    var part = run
                    part.text = String(letter)
                    if letter != " " { add(part, x, end - x) }
                    x = end
                }
            }
        }
        return letters
    }
}

extension RollingText.Letter {
    fileprivate var midX: CGFloat { spot.x + size.width / 2 }
    fileprivate func vanish(_ look: inout LayerProperties) {
        look.opacity = 0
        look.transform.scale = CGSize(width: 0.37, height: 0.37)
        look.filters = [.blur(run.face.size * 0.088)]
    }
}
extension Timing {
    fileprivate func after(_ seconds: Double) -> Timing {
        var timing = self
        timing.delay = seconds
        return timing
    }
}
