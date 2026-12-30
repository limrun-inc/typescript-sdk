import Foundation
import Graphics
import Layers

/// Like UITextField, and UITextView when it wraps. It draws the text, the caret and the selection, while an invisible
/// field in the page takes the typing: only the page has keyboards, dictation and paste.
@MainActor package final class TextInput: Component {
    package var text = "" {
        didSet {
            guard text != oldValue else { return }
            // The page puts the caret into the text that it knows.
            responder.semantics?.value = text
            selection = clamped(selection)
        }
    }
    package var prompt = "", lineHeight: CGFloat = 22, color = RGBA.black
    /// A prompt with looks of its own, and how high it is.
    package var hint: ((CGFloat) -> (contents: TextContents, height: CGFloat))?
    /// The color of a prompt that is not a placeholder like in other fields.
    package var promptColor: RGBA?
    package var input = Semantics.Input(face: FontFace(size: 17))
    /// Room around the text, as text editors keep.
    package var inset = CGSize.zero
    /// Breaks text in several styles into lines of a width. Nil gives all of it the face of `input`.
    package var write: ((CGFloat) -> WrittenText?)?
    /// What someone typed.
    package struct Edit {
        /// What it replaces, and with what.
        package var range: NSRange, words: String
        /// The whole text after it.
        package var text: String
    }
    /// Takes over what someone typed while `text` is still the old one. Nil lets the text change.
    package var typed: ((Edit) -> Void)?
    package var changed: (String) -> Void = { _ in }, focused: (Bool) -> Void = { _ in }, submitted: (() -> Void)?
    package private(set) var isFocused = false

    private let inside = Layer(), marks = Layer(), words = Layer(), caret = Layer()
    package private(set) var selection = 0..<0
    /// Called when a person moves the caret or the selection.
    package var selected: () -> Void = {}
    private var blinks = 0.0, start: CGFloat?

    /// - Parameter scrolls: Whether text that does not fit moves inside. Otherwise something around the field does.
    package init(scrolls: Bool = true) {
        super.init()
        layer.add(inside)
        inside.setSublayers([marks, words, caret])
        responder.received = { [weak self] in self?.received($0, $1) }
        responder.activated = { [weak self] in self?.focus() }
        var recognizers = [
            Recognizer(
                .tap(count: 1),
                ended: { [weak self] d in
                    guard let self else { return }
                    let at = CGPoint(
                        x: d.location.x + inside.properties.scroll.x, y: d.location.y + inside.properties.scroll.y)
                    let offset = written(size.width).offset(at: CGPoint(x: at.x - inset.width, y: at.y - inset.height))
                    move(to: offset..<offset)
                    focus()
                })
        ]
        if scrolls {
            recognizers.append(
                Recognizer(
                    .drag(distance: 8, .vertical),
                    changed: { [weak self] d in
                        guard let self, input.isMultiline else { return }
                        if start == nil { start = inside.properties.scroll.y + d.translation.height }
                        scroll(to: start! - d.translation.height)
                    }, reset: { [weak self] in self?.start = nil }))
        }
        responder.setRecognizers(recognizers)
    }
    private func clamped(_ range: Range<Int>) -> Range<Int> {
        let length = text.utf16.count
        return min(max(0, range.lowerBound), length)..<min(max(0, range.upperBound), length)
    }
    private func move(to new: Range<Int>) {
        let new = clamped(new)
        guard new != selection else { return }
        selection = new
        selected()
    }

    /// Puts the caret into the field.
    package func focus(atEnd: Bool = false) {
        if atEnd { selection = text.utf16.count..<text.utf16.count }
        SemanticTree.shared.ask("focus", layer, "\(selection.lowerBound)\u{1F}\(selection.upperBound)")
    }
    package func select(_ range: Range<Int>) {
        selection = clamped(range)
        if isFocused { focus() }
    }
    /// The field with the caret.
    package private(set) static weak var edited: TextInput?
    package func blur() { SemanticTree.shared.ask("blur", layer) }

    private func received(_ name: String, _ value: String) {
        switch name {
        case "input":
            SemanticTree.shared.heard(value, layer)
            if let typed {
                typed(edit(to: value))
                // The next key must not bring back what was refused.
                if text != value { SemanticTree.shared.flush() }
            } else {
                text = value
                changed(value)
            }
        case "select":
            let ends = value.split(separator: ",").compactMap { Int($0) }
            if ends.count == 2 { move(to: min(ends[0], ends[1])..<max(ends[0], ends[1])) }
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

    /// What someone did to get from one text to another. The page only reports the whole text.
    private func edit(to text: String) -> Edit {
        let (old, new) = (Array(self.text.utf16), Array(text.utf16))
        func part(_ range: Range<Int>) -> Edit? {
            let count = new.count - old.count + range.count
            guard range.upperBound <= old.count, count >= 0, range.lowerBound + count <= new.count else { return nil }
            let added = new[range.lowerBound..<range.lowerBound + count]
            guard old[..<range.lowerBound] + added + old[range.upperBound...] == new[...] else { return nil }
            return Edit(
                range: NSRange(location: range.lowerBound, length: range.count),
                words: String(decoding: added, as: UTF16.self), text: text)
        }
        if new.count >= old.count - selection.count, let typed = part(selection) { return typed }
        let deleted = old.count - new.count
        if selection.isEmpty, deleted > 0, selection.lowerBound >= deleted,
            let deleted = part(selection.lowerBound - deleted..<selection.lowerBound)
        {
            return deleted
        }
        let start = zip(old, new).prefix { $0 == $1 }.count
        let end = zip(old[start...].reversed(), new[start...].reversed()).prefix { $0 == $1 }.count
        return part(start..<old.count - end)
            ?? Edit(range: NSRange(location: 0, length: old.count), words: text, text: text)
    }

    // MARK: Drawing

    private var shown: String { input.isSecure ? String(repeating: "•", count: text.count) : text }
    private func lay(_ text: String, _ width: CGFloat) -> TextLayout {
        TextLayout(
            [TextRun(text, input.face)], width: input.isMultiline ? max(1, width) : .infinity,
            lineHeight: lineHeight, textHeight: input.face.lineHeight, ascent: input.face.ascent)
    }
    private func written(_ width: CGFloat) -> WrittenText {
        let room = width - 2 * inset.width
        if let text = write?(room) { return text }
        let l = lay(shown, room)
        return WrittenText(
            l, lineHeight: lineHeight, letters: input.face.lineHeight,
            width: input.isMultiline ? room : max(room, l.size.width), alignment: input.alignment)
    }
    /// How tall the field is with everything in it.
    override package func sizeThatFits(width: CGFloat?, height: CGFloat?) -> CGSize {
        let w = width ?? 120
        if text.isEmpty, let hint {
            return CGSize(width: w, height: max(lineHeight, hint(w - 2 * inset.width).height) + 2 * inset.height)
        }
        guard input.isMultiline else { return CGSize(width: w, height: lineHeight) }
        let lines = max(1, lay(text.isEmpty ? prompt : shown, w - 2 * inset.width).lines.count)
        return CGSize(width: w, height: CGFloat(lines) * lineHeight + 2 * inset.height)
    }
    override package func layout(_ timing: Timing?) {
        var s = Semantics(.field, label: label ?? prompt)
        s.value = text
        s.isEnabled = appearance.isEnabled
        s.input = input
        responder.semantics = s
        layer.touchability = appearance.isEnabled ? .solid : .off
        layer.update { $0.clip = .rectangle }
        inside.update { $0.frame = CGRect(origin: .zero, size: size) }
        let written = written(size.width)
        let place = CGRect(x: inset.width, y: inset.height, width: written.width, height: written.height)
        words.update {
            $0.frame = place
            $0.opacity = appearance.isEnabled ? 1 : 0.5
            if text.isEmpty, let hint = hint?(place.width) {
                $0.frame.size.height = hint.height
                $0.contents = .text(hint.contents)
            } else if text.isEmpty {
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
                $0.contents = .text(TextContents(written.layout, fill: .color(color), alignment: written.alignment))
            }
        }
        let length = shown.utf16.count
        selection = min(selection.lowerBound, length)..<min(selection.upperBound, length)
        let boxes = isFocused ? written.boxes(of: selection) : []
        while marks.sublayers.count < boxes.count { marks.add(Layer()) }
        for (i, mark) in marks.sublayers.enumerated() {
            mark.update {
                $0.isHidden = i >= boxes.count
                guard i < boxes.count else { return }
                $0.frame = boxes[i].offsetBy(dx: place.minX, dy: place.minY)
                $0.contents = .fill(.rectangle, .color(appearance.tint.faded(0.2)))
            }
        }
        caret.update {
            $0.isHidden = !isFocused || !selection.isEmpty
            $0.frame = written.caret(at: selection.upperBound).offsetBy(dx: place.minX, dy: place.minY)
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
        let tall = written(size.width).height + 2 * inset.height
        inside.update { $0.scroll.y = min(max(0, y), max(0, tall - size.height)) }
    }
}
