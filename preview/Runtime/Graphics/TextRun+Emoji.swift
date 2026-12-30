import Foundation

extension Unicode.Scalar {
    /// Whether the font has a picture for this, whatever color the text has.
    package var isDrawnInColor: Bool {
        properties.isEmojiPresentation || value == 0xFE0F || (properties.isEmoji && value > 0x1F000)
    }
}

extension TextRun {
    package var isPicture: Bool {
        // Most texts have none, and their bytes say so at once.
        text.utf8.contains { $0 >= 0x80 } && text.unicodeScalars.contains(where: \.isDrawnInColor)
    }

    /// The run in parts that are all pictures or all letters, because only letters take the text's color.
    package var split: [TextRun] {
        guard symbol == nil, isPicture else { return [self] }
        var out: [TextRun] = []
        var last: Bool?
        for c in text {
            let isPicture = c.unicodeScalars.contains(where: \.isDrawnInColor)
            if isPicture == last {
                out[out.count - 1].text.append(c)
            } else {
                var run = self
                run.text = String(c)
                out.append(run)
                last = isPicture
            }
        }
        return out
    }
}
