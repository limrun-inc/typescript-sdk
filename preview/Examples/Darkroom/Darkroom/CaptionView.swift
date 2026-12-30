import CoreText
import SwiftUI

/// A caption that Core Text sets.
struct CaptionView: UIViewRepresentable {
    let title: String, text: String

    func makeUIView(context: Context) -> CaptionUIView {
        let view = CaptionUIView()
        view.backgroundColor = .clear
        view.isAccessibilityElement = true
        return view
    }
    func updateUIView(_ view: CaptionUIView, context: Context) {
        (view.title, view.text) = (title, text)
        view.accessibilityLabel = title
    }
}

final class CaptionUIView: UIView {
    var title = "" { didSet { setNeedsDisplay() } }
    var text = "" { didSet { setNeedsDisplay() } }

    override func draw(_ rect: CGRect) {
        guard let context = UIGraphicsGetCurrentContext() else { return }
        // Core Text counts from the bottom.
        context.textMatrix = .identity
        context.translateBy(x: 0, y: bounds.height)
        context.scaleBy(x: 1, y: -1)
        let setter = CTFramesetterCreateWithAttributedString(caption)
        let frame = CTFramesetterCreateFrame(setter, CFRange(), CGPath(rect: bounds, transform: nil), nil)
        CTFrameDraw(frame, context)
    }

    /// Made for every drawing, because its colors change with the appearance.
    private var caption: NSAttributedString {
        func style(_ alignment: CTTextAlignment, spacing: CGFloat) -> CTParagraphStyle {
            var (alignment, spacing) = (alignment, spacing)
            return withUnsafePointer(to: &alignment) { alignment in
                withUnsafePointer(to: &spacing) { spacing in
                    let settings = [
                        CTParagraphStyleSetting(
                            spec: .alignment, valueSize: MemoryLayout<CTTextAlignment>.size, value: alignment),
                        CTParagraphStyleSetting(
                            spec: .paragraphSpacing, valueSize: MemoryLayout<CGFloat>.size, value: spacing),
                    ]
                    return CTParagraphStyleCreate(settings, settings.count)
                }
            }
        }
        func key(_ name: CFString) -> NSAttributedString.Key { NSAttributedString.Key(name as String) }
        let result = NSMutableAttributedString(
            string: title + "\n",
            attributes: [
                key(kCTFontAttributeName): CTFontCreateWithName("Georgia-Bold" as CFString, 20, nil),
                key(kCTForegroundColorAttributeName): UIColor.label.cgColor,
                key(kCTParagraphStyleAttributeName): style(.center, spacing: 8),
            ])
        result.append(
            NSAttributedString(
                string: text,
                attributes: [
                    key(kCTFontAttributeName): CTFontCreateWithName("Georgia" as CFString, 15, nil),
                    key(kCTForegroundColorAttributeName): UIColor.secondaryLabel.cgColor,
                    key(kCTParagraphStyleAttributeName): style(.center, spacing: 0),
                ]))
        return result
    }
}
