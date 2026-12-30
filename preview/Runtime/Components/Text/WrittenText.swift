import Foundation
import Graphics

/// Text in lines, each of its own height, and the places between its letters. Everything counts from its corner.
package struct WrittenText {
    package struct Row {
        package var top: CGFloat, height: CGFloat
        package init(top: CGFloat, height: CGFloat) { (self.top, self.height) = (top, height) }
    }
    package var layout: TextLayout, rows: [Row], width: CGFloat, alignment: CGFloat
    /// How tall the caret is in the middle of a row. Nil is a little taller than the row.
    private var caretHeight: CGFloat?

    /// Text with lines and places of its own.
    package init(_ layout: TextLayout, rows: [Row], width: CGFloat) {
        (self.layout, self.rows, self.width, alignment) = (layout, rows, width, 0)
    }
    /// Lines that are all as high.
    init(_ layout: TextLayout, lineHeight: CGFloat, letters: CGFloat, width: CGFloat, alignment: CGFloat) {
        (self.layout, self.width, self.alignment, caretHeight) = (layout, width, alignment, letters)
        rows = (0..<max(1, layout.lines.count)).map { Row(top: CGFloat($0) * lineHeight, height: lineHeight) }
    }

    package var height: CGFloat { rows.last.map { $0.top + $0.height } ?? 0 }
    private func left(_ line: Int) -> CGFloat {
        layout.lines.isEmpty
            ? width * alignment : layout.offset(of: layout.lines[line], in: width, alignment: alignment)
    }
    /// Offsets count UTF-16 units.
    package func caret(at offset: Int) -> CGRect {
        let place = layout.place(of: offset)
        guard rows.indices.contains(place.line) else { return .null }
        let row = rows[place.line]
        let tall = caretHeight ?? row.height + 2
        return CGRect(
            x: left(place.line) + place.x - 1, y: row.top + (row.height - tall) / 2, width: 2, height: tall)
    }
    /// What a selection covers.
    package func boxes(of range: Range<Int>) -> [CGRect] {
        layout.parts(of: range).map {
            CGRect(
                x: left($0.line) + $0.from, y: rows[$0.line].top, width: $0.to - $0.from, height: rows[$0.line].height)
        }
    }
    /// The nearest place between two letters.
    package func offset(at p: CGPoint) -> Int {
        guard !layout.lines.isEmpty else { return 0 }
        let row = min(rows.lastIndex { $0.top <= p.y } ?? 0, layout.lines.count - 1)
        return layout.offset(line: row, x: p.x - left(row))
    }
}
