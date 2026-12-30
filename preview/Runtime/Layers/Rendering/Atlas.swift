import Foundation
import Graphics

/// One large texture that holds every glyph and symbol on the screen.
struct Atlas {
    static let texture = 2, side = 4096
    enum Key: Hashable {
        case text(String, FontFace, Double)
        case symbol(SymbolDrawing, Int, Int)
    }
    struct Entry {
        var x, y, width, height: Int, isColored: Bool
        var uv: SIMD4<Float> {
            let s = Float(Atlas.side)
            return SIMD4(Float(x) / s, Float(y) / s, Float(x + width) / s, Float(y + height) / s)
        }
    }
    private var entries: [Key: Entry] = [:]
    /// Rows of entries, each as high as its first one.
    private var shelves: [(y: Int, height: Int, used: Int)] = []
    private var bottom = 0
    /// Turns true when a new entry found no room. The renderer then starts over with an empty atlas.
    private(set) var isFull = false

    mutating func clear() { self = Atlas() }

    mutating func entry(_ key: Key, _ width: Int, _ height: Int, _ draw: (Entry) -> Void) -> Entry? {
        if let known = entries[key] { return known }
        // A free pixel around each entry keeps neighbours from showing.
        let (w, h) = (min(width, Self.side - 2) + 2, min(height, Self.side - 2) + 2)
        var at: (Int, Int)?
        for i in shelves.indices where shelves[i].height >= h && shelves[i].height <= h + h / 3 + 8 {
            if shelves[i].used + w <= Self.side {
                at = (shelves[i].used, shelves[i].y)
                shelves[i].used += w
                break
            }
        }
        if at == nil {
            guard bottom + h <= Self.side else {
                isFull = true
                return nil
            }
            shelves.append((bottom, h, w))
            at = (0, bottom)
            bottom += h
        }
        var isColored = false
        if case .text(let text, _, _) = key { isColored = text.unicodeScalars.contains(where: \.isDrawnInColor) }
        let entry = Entry(x: at!.0 + 1, y: at!.1 + 1, width: w - 2, height: h - 2, isColored: isColored)
        entries[key] = entry
        draw(entry)
        return entry
    }
}
