import CoreText
import UIKit

private func recordFonts() {
    let fonts = [
        ("system", UIFont.systemFont(ofSize: 17) as CTFont), ("large", UIFont.systemFont(ofSize: 40) as CTFont),
        ("georgia", CTFontCreateWithName("Georgia" as CFString, 20, nil)),
        ("unknown", CTFontCreateWithName("NoSuchFont" as CFString, 20, nil)),
    ]
    for (name, font) in fonts {
        record(
            "font.\(name).metrics",
            [
                CTFontGetAscent(font), CTFontGetDescent(font), CTFontGetLeading(font), CTFontGetCapHeight(font),
                CTFontGetXHeight(font),
            ])
    }
    record("font.unknown.family", CTFontCopyFamilyName(fonts[3].1) as String)
}

private let sentence = "The quick brown fox jumps over the lazy dog and keeps running until the sun goes down."

private func recordLines(_ name: String, _ font: UIFont) {
    let text = NSAttributedString(string: sentence, attributes: [.font: font])
    let line = CTLineCreateWithAttributedString(text)
    record("line.\(name).width", [CTLineGetTypographicBounds(line, nil, nil, nil)])
    record("line.\(name).offsets", [0, 1, 4, 10].map { CTLineGetOffsetForStringIndex(line, $0, nil) })
    record(
        "line.\(name).indexes",
        [0, 5, 50, 5000].map { "\(CTLineGetStringIndexForPosition(line, CGPoint(x: $0, y: 0)))" }.joined(separator: " ")
    )
    let setter = CTFramesetterCreateWithAttributedString(text)
    let size = CTFramesetterSuggestFrameSizeWithConstraints(
        setter, CFRange(), nil, CGSize(width: 200, height: CGFloat.greatestFiniteMagnitude), nil)
    record("line.\(name).suggested", [size.width, size.height])
}

private func recordParagraph(_ name: String, _ change: (NSMutableParagraphStyle) -> Void) {
    let style = NSMutableParagraphStyle()
    change(style)
    let text = NSAttributedString(
        string: "One two three four five six\nSeven",
        attributes: [.font: UIFont.systemFont(ofSize: 17), .paragraphStyle: style])
    let setter = CTFramesetterCreateWithAttributedString(text)
    let box = CGPath(rect: CGRect(x: 10, y: 20, width: 120, height: 200), transform: nil)
    let frame = CTFramesetterCreateFrame(setter, CFRange(), box, nil)
    var origins = [CGPoint](repeating: .zero, count: CFArrayGetCount(CTFrameGetLines(frame)))
    CTFrameGetLineOrigins(frame, CFRange(), &origins)
    record("paragraph.\(name).origins", origins.flatMap { [$0.x, $0.y] })
    let bounds = text.boundingRect(
        with: CGSize(width: 120, height: 1000), options: .usesLineFragmentOrigin, context: nil)
    record("paragraph.\(name).bounds", [bounds.width, bounds.height])
}

func recordTypesetting() {
    recordFonts()
    recordLines("system", .systemFont(ofSize: 17))
    recordLines("georgia", UIFont(name: "Georgia", size: 20)!)
    recordParagraph("plain") { _ in }
    recordParagraph("centered") { $0.alignment = .center }
    recordParagraph("right") { $0.alignment = .right }
    recordParagraph("lineSpacing") { $0.lineSpacing = 5 }
    recordParagraph("paragraphSpacing") { $0.paragraphSpacing = 10 }
    recordParagraph("multiple") { $0.lineHeightMultiple = 1.5 }
    recordParagraph("minimum") { $0.minimumLineHeight = 30 }
    recordParagraph("indents") { style in
        style.firstLineHeadIndent = 20
        style.headIndent = 10
    }
    let font = UIFont.systemFont(ofSize: 17)
    let kerned = NSAttributedString(string: "AVA", attributes: [.font: font, .kern: 5])
    let width = { (text: NSAttributedString) in
        CTLineGetTypographicBounds(CTLineCreateWithAttributedString(text), nil, nil, nil)
    }
    record("line.kern", [width(kerned) - width(NSAttributedString(string: "AVA", attributes: [.font: font]))])
}
