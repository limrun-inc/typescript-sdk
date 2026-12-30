import Foundation
import Graphics
import Layers

/// Like UITextField, and UITextView when it wraps. It draws the text, the caret and the selection, while an invisible
/// field in the page takes the typing: only the page has keyboards, dictation and paste.
@MainActor package final class TextInput: Component {
    package var text = "", prompt = "", lineHeight: CGFloat = 22, color = RGBA.black
    /// The color of a prompt that is not a placeholder like in other fields.
    package var promptColor: RGBA?
    package var input = Semantics.Input(face: FontFace(size: 17))
    /// Room around the text, as text editors keep.
    package var inset = CGSize.zero
    package var changed: (String) -> Void = { _ in }, focused: (Bool) -> Void = { _ in }, submitted: (() -> Void)?
    package private(set) var isFocused = false

    private let inside = Layer(), marks = Layer(), words = Layer(), caret = Layer()
    package private(set) var selection = 0..<0
    /// Called when the caret or the selection moves in the page.
    package var selected: () -> Void = {}
    private var blinks = 0.0, start: CGFloat?

    override package init() {
        super.init()
        layer.add(inside)
        inside.setSublayers([marks, words, caret])
        responder.received = { [weak self] in self?.received($0, $1) }
        responder.activated = { [weak self] in self?.focus() }
        responder.setRecognizers([
            Recognizer(
                .tap(count: 1),
                ended: { [weak self] d in
                    guard let self else { return }
                    let at = CGPoint(
                        x: d.location.x + inside.properties.scroll.x, y: d.location.y + inside.properties.scroll.y)
                    let (written, place) = written(size.width)
                    let line = Int(((at.y - place.minY) / lineHeight).rounded(.down))
                    let row = min(max(0, line), max(0, written.lines.count - 1))
                    let left =
                        written.lines.isEmpty
                        ? 0 : written.offset(of: written.lines[row], in: place.width, alignment: input.alignment)
                    let offset = written.offset(line: row, x: at.x - place.minX - left)
                    selection = offset..<offset
                    focus()
                }),
            Recognizer(
                .drag(distance: 8, .vertical),
                changed: { [weak self] d in
                    guard let self, input.isMultiline else { return }
                    if start == nil { start = inside.properties.scroll.y + d.translation.height }
                    scroll(to: start! - d.translation.height)
                }, reset: { [weak self] in self?.start = nil }),
        ])
    }

    /// Puts the caret into the field.
    package func focus(atEnd: Bool = false) {
        if atEnd { selection = text.utf16.count..<text.utf16.count }
        SemanticTree.shared.ask("focus", layer, "\(selection.lowerBound)\u{1F}\(selection.upperBound)")
    }
    package func select(_ range: Range<Int>) {
        selection = range
        if isFocused { focus() }
    }
    /// The field with the caret.
    package private(set) static weak var edited: TextInput?
    package func blur() { SemanticTree.shared.ask("blur", layer) }

    private func received(_ name: String, _ value: String) {
        switch name {
        case "input":
            text = value
            SemanticTree.shared.heard(value, layer)
            changed(value)
        case "select":
            let ends = value.split(separator: ",").compactMap { Int($0) }
            if ends.count == 2 { selection = min(ends[0], ends[1])..<max(ends[0], ends[1]) }
            selected()
        case "focus", "blur":
            isFocused = name == "focus"
            if isFocused { Self.edited = self } else if Self.edited === self { Self.edited = nil }
            focused(isFocused)
        case "enter": if let submitted { submitted() } else { blur() }
        default: return
        }
        blinks = LayerClock.now
        layout(nil)
        showCaret()
    }

    // MARK: Drawing

    private var shown: String { input.isSecure ? String(repeating: "•", count: text.count) : text }
    private func lay(_ text: String, _ width: CGFloat) -> TextLayout {
        TextLayout(
            [TextRun(text, input.face)], width: input.isMultiline ? max(1, width) : .infinity,
            lineHeight: lineHeight, textHeight: input.face.lineHeight, ascent: input.face.ascent)
    }
    private func written(_ width: CGFloat) -> (TextLayout, CGRect) {
        let room = width - 2 * inset.width
        let l = lay(shown, room)
        let height = CGFloat(max(1, l.lines.count)) * lineHeight
        return (
            l,
            CGRect(
                x: inset.width, y: inset.height, width: input.isMultiline ? room : max(room, l.size.width),
                height: height)
        )
    }
    /// How tall the field is with everything in it.
    override package func sizeThatFits(width: CGFloat?, height: CGFloat?) -> CGSize {
        let w = width ?? 120
        guard input.isMultiline else { return CGSize(width: w, height: lineHeight) }
        let lines = max(1, lay(text.isEmpty ? prompt : shown, w - 2 * inset.width).lines.count)
        return CGSize(width: w, height: CGFloat(lines) * lineHeight + 2 * inset.height)
    }
    override package func layout(_ timing: Timing?) {
        var s = Semantics(.field, label: prompt)
        s.value = text
        s.isEnabled = appearance.isEnabled
        s.input = input
        responder.semantics = s
        layer.touchability = appearance.isEnabled ? .solid : .off
        layer.update { $0.clip = .rectangle }
        inside.update { $0.frame = CGRect(origin: .zero, size: size) }
        let (l, place) = written(size.width)
        words.update {
            $0.frame = place
            $0.opacity = appearance.isEnabled ? 1 : 0.5
            if text.isEmpty {
                var hint = lay(prompt, place.width)
                if !input.isMultiline {
                    hint = TextLayout(
                        [TextRun(prompt, input.face)], width: place.width, lines: 1, lineHeight: lineHeight,
                        textHeight: input.face.lineHeight, ascent: input.face.ascent)
                }
                $0.frame.size.height = CGFloat(max(1, hint.lines.count)) * lineHeight
                $0.contents = .text(
                    TextContents(
                        hint, fill: .color(promptColor ?? appearance.pick(.placeholder)), alignment: input.alignment))
            } else {
                $0.contents = .text(TextContents(l, fill: .color(color), alignment: input.alignment))
            }
        }
        let length = shown.utf16.count
        selection = min(selection.lowerBound, length)..<min(selection.upperBound, length)
        func left(_ line: Int) -> CGFloat {
            place.minX
                + (l.lines.isEmpty
                    ? place.width * input.alignment
                    : l.offset(of: l.lines[line], in: place.width, alignment: input.alignment))
        }
        let parts = isFocused ? l.parts(of: selection) : []
        while marks.sublayers.count < parts.count { marks.add(Layer()) }
        for (i, mark) in marks.sublayers.enumerated() {
            mark.update {
                $0.isHidden = i >= parts.count
                guard i < parts.count else { return }
                let p = parts[i]
                $0.frame = CGRect(
                    x: left(p.line) + p.from, y: place.minY + CGFloat(p.line) * lineHeight, width: p.to - p.from,
                    height: lineHeight)
                $0.contents = .fill(.rectangle, .color(appearance.tint.faded(0.2)))
            }
        }
        let at = l.place(of: selection.upperBound)
        let tall = input.face.lineHeight
        caret.update {
            $0.isHidden = !isFocused || !selection.isEmpty
            $0.frame = CGRect(
                x: left(at.line) + at.x - 1, y: place.minY + CGFloat(at.line) * lineHeight + (lineHeight - tall) / 2,
                width: 2, height: tall)
            $0.contents = .fill(.capsule, .color(appearance.tint))
        }
        if isFocused, caret.onFrame == nil {
            caret.onFrame = { [weak self] now in
                guard let self, isFocused, layer.superlayer != nil else { return .still }
                let on = (now - blinks).truncatingRemainder(dividingBy: 1) < 0.5
                caret.update { $0.opacity = on ? 1 : 0 }
                return .idle
            }
        }
    }
    private func showCaret() {
        let c = caret.properties.frame
        inside.update {
            if input.isMultiline {
                $0.scroll.y = min(max($0.scroll.y, c.maxY + inset.height - size.height), max(0, c.minY - inset.height))
            } else {
                let most = max(0, words.properties.frame.width + 2 - size.width)
                $0.scroll.x = isFocused ? min(max($0.scroll.x, c.maxX - size.width), c.minX, most) : 0
                $0.scroll.x = max(0, $0.scroll.x)
            }
        }
    }
    private func scroll(to y: CGFloat) {
        let tall = written(size.width).1.height + 2 * inset.height
        inside.update { $0.scroll.y = min(max(0, y), max(0, tall - size.height)) }
    }
}
