import CHost
import Foundation

/// Widths of text, which only the page's font engine knows.
package enum TextMeasuring {
    private struct Key: Hashable { var face: FontFace, text: String }
    nonisolated(unsafe) private static var widths: [Key: CGFloat] = [:]
    nonisolated(unsafe) private static var digits: [FontFace: CGFloat] = [:]

    package static func width(_ text: String, _ face: FontFace) -> CGFloat {
        if text.isEmpty { return 0 }
        let key = Key(face: face, text: text)
        if let known = widths[key] { return known }
        let width: CGFloat
        if face.hasEvenDigits, text.contains(where: \.isASCIIDigit) {
            width = pieces(text, face).last.map { $0.x + self.width($0.text, plain(face), of: digitWidth(face)) } ?? 0
        } else {
            width = ask(text, face)
        }
        if widths.count > 50_000 { widths.removeAll() }
        widths[key] = width
        return width
    }

    /// Parts of a text with where each starts. Text is one part, unless its digits need even widths.
    package static func pieces(_ text: String, _ face: FontFace) -> [(text: String, x: CGFloat)] {
        guard face.hasEvenDigits, text.contains(where: \.isASCIIDigit) else { return [(text, 0)] }
        let (plain, cell) = (plain(face), digitWidth(face))
        var out: [(String, CGFloat)] = []
        var x: CGFloat = 0
        var words = ""
        func endWords() {
            if words.isEmpty { return }
            out.append((words, x))
            x += width(words, plain)
            words = ""
        }
        for c in text {
            if c.isASCIIDigit {
                endWords()
                let s = String(c)
                out.append((s, x + (cell - width(s, plain)) / 2))
                x += cell
            } else {
                words.append(c)
            }
        }
        endWords()
        return out
    }

    private static func width(_ text: String, _ face: FontFace, of cell: CGFloat) -> CGFloat {
        let width = width(text, face)
        return text.count == 1 && text.first!.isASCIIDigit ? (cell + width) / 2 : width
    }
    private static func plain(_ face: FontFace) -> FontFace {
        var face = face
        face.hasEvenDigits = false
        return face
    }
    private static func digitWidth(_ face: FontFace) -> CGFloat {
        if let known = digits[face] { return known }
        let width = ask("0", plain(face))
        digits[face] = width
        return width
    }

    private static func ask(_ text: String, _ face: FontFace) -> CGFloat {
        var (request, text) = (face.request, text)
        return request.withUTF8 { f in
            text.withUTF8 { t in
                CGFloat(host_text_width(f.baseAddress, Int32(f.count), t.baseAddress, Int32(t.count)))
            }
        }
    }
}

extension Character {
    var isASCIIDigit: Bool { "0" <= self && self <= "9" }
}
