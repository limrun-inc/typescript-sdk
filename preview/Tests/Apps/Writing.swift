import SwiftUI
import UIKit

/// Writes down what a text view says about its text, so that iOS and the preview can be compared line by line.
@main struct WritingApp: App {
    var body: some Scene { WindowGroup { Pad().ignoresSafeArea(.keyboard) } }
}

struct Pad: View {
    static let writer = Writer()
    @State private var lines: [String] = []
    var body: some View {
        VStack(alignment: .leading) {
            Shown(view: Self.writer.view).frame(width: 240, height: 100).background(.yellow.opacity(0.2))
            HStack(spacing: 20) {
                Button("Judge") { lines = Self.writer.judge() }
                Button("Start list") { Self.writer.startList() }
                Button("Heard") { lines = [Self.writer.typed] }
            }
            ScrollView {
                VStack(alignment: .leading) { ForEach(lines, id: \.self) { Text($0).font(.system(size: 9)) } }
            }
        }.padding()
    }
}

struct Shown: UIViewRepresentable {
    let view: UITextView
    func makeUIView(context: Context) -> UITextView { view }
    func updateUIView(_ view: UITextView, context: Context) {}
}

final class Writer: NSObject, UITextViewDelegate {
    let view = UITextView(frame: .zero, textContainer: nil)
    private var heard: [String] = []
    private var refuses = false, isList = false
    func startList() {
        isList = true
        view.text = "- a"
        heard = []
    }
    var typed: String { "\(heard.joined(separator: ", ")) -> \(view.text!.debugDescription)" }
    override init() {
        super.init()
        view.delegate = self
        view.accessibilityLabel = "Paper"
        view.font = .systemFont(ofSize: 16)
        view.text = "Milk\nBread and butter"
    }
    func textView(_ view: UITextView, shouldChangeTextIn range: NSRange, replacementText text: String) -> Bool {
        heard.append("should \(range.location)+\(range.length) '\(text)'")
        if text == "\n", isList {
            // Goes on with the list, as many editors do.
            view.replace(view.textRange(from: place(range.location), to: place(range.location))!, withText: "\n- ")
            return false
        }
        return !refuses && text != "!"
    }
    func textViewDidChange(_ view: UITextView) { heard.append("change") }
    func textViewDidChangeSelection(_ view: UITextView) {
        heard.append("select \(view.selectedRange.location)+\(view.selectedRange.length)")
    }
    func scrollViewDidScroll(_ view: UIScrollView) { heard.append("scroll") }

    private func round(_ n: CGFloat) -> String { String(format: "%.1f", Double(n)) }
    private func box(_ r: CGRect) -> String {
        "\(round(r.minX)) \(round(r.minY)) \(round(r.width)) \(round(r.height))"
    }
    private func say(_ size: CGSize) -> String { "\(round(size.width))x\(round(size.height))" }
    private func place(_ n: Int) -> UITextPosition { view.position(from: view.beginningOfDocument, offset: n)! }
    private func caret(_ n: Int) -> String { box(view.caretRect(for: place(n))) }

    func judge() -> [String] {
        var lines: [String] = []
        func note(_ name: String, _ value: Any) { lines.append("\(name): \(value)") }
        func hear(_ name: String, _ act: () -> Void) {
            heard = []
            act()
            note(name, heard.joined(separator: ", ") + " -> \(view.text!.debugDescription)")
        }
        note("bounds", box(view.bounds))
        note("insets", "\(view.textContainerInset) \(view.textContainer.lineFragmentPadding)")
        note("content", say(view.contentSize))
        note("own size", say(view.intrinsicContentSize))
        view.isScrollEnabled = false
        note("own size still", say(view.intrinsicContentSize))
        note("fits 240", say(view.sizeThatFits(CGSize(width: 240, height: 1000))))
        note("fits 90", say(view.sizeThatFits(CGSize(width: 90, height: 1000))))
        view.isScrollEnabled = true
        note("caret 0", caret(0))
        note("caret 4", caret(4))
        note("caret 5", caret(5))
        note("caret 21", caret(21))
        note(
            "nearest", view.offset(from: view.beginningOfDocument, to: view.closestPosition(to: CGPoint(x: 9, y: 35))!))
        note("beyond", view.position(from: view.beginningOfDocument, offset: 99) == nil)
        hear("set text") { view.text = "One\n" }
        note("caret at end", caret(4))
        note("content", say(view.contentSize))
        note("selected", view.selectedRange)
        hear("select") { view.selectedRange = NSRange(location: 1, length: 2) }
        hear("insert") { view.insertText("x") }
        hear("delete") { view.deleteBackward() }
        hear("replace") { view.replace(view.textRange(from: place(0), to: place(1))!, withText: "Tw") }
        note("selected", view.selectedRange)
        refuses = true
        hear("refused insert") { view.insertText("x") }
        hear("refused replace") { view.replace(view.textRange(from: place(0), to: place(1))!, withText: "P") }
        refuses = false

        view.typingAttributes = [.font: UIFont.systemFont(ofSize: 30), .foregroundColor: UIColor.red]
        view.selectedRange = NSRange(location: 1, length: 0)
        note("typing keeps", (view.typingAttributes[.font] as? UIFont)?.pointSize ?? 0)
        view.typingAttributes = [.font: UIFont.systemFont(ofSize: 30), .foregroundColor: UIColor.red]
        view.insertText("Q")
        note("typed font", sizes())
        view.font = .systemFont(ofSize: 20)
        note("one font", sizes())
        hear("storage") {
            view.textStorage.addAttribute(
                .font, value: UIFont.systemFont(ofSize: 10), range: NSRange(location: 0, length: 2))
        }
        note("styled", sizes())
        note("caret 1", caret(1))
        note("caret 3", caret(3))
        view.text = "Fresh"
        note("fresh", sizes())
        view.attributedText = NSAttributedString(string: "Plain")
        note("attributed", sizes())
        note("font", view.font?.pointSize ?? 0)

        let style = NSMutableParagraphStyle()
        (style.firstLineHeadIndent, style.headIndent) = (10, 30)
        view.font = .systemFont(ofSize: 16)
        view.text = "Some words that need two lines in here\n"
        view.textStorage.addAttribute(.paragraphStyle, value: style, range: NSRange(location: 0, length: 39))
        note("indent 0", caret(0))
        note("indent 38", caret(38))
        note("indent 39", caret(39))
        view.textContainerInset = UIEdgeInsets(top: 1, left: 2, bottom: 3, right: 4)
        view.textContainer.lineFragmentPadding = 0
        view.text = "A\nB\nC\nD\nE\nF\nG\nH"
        note("content", say(view.contentSize))
        note("caret inset", caret(0))
        view.text = ""
        note("caret empty", caret(0))
        note("content", say(view.contentSize))
        note("has text", view.hasText)
        view.text = "Short"
        hear("deleted below the caret") {
            view.textStorage.deleteCharacters(in: NSRange(location: 1, length: 4))
            view.insertText("o")
        }
        note("selected", view.selectedRange)
        return lines
    }
    private func sizes() -> String {
        var all: [String] = []
        let text = view.textStorage
        text.enumerateAttribute(.font, in: NSRange(location: 0, length: text.length)) { font, range, _ in
            all.append("\(range.location)+\(range.length)=\((font as? UIFont)?.pointSize ?? 0)")
        }
        return all.joined(separator: " ")
    }
}
