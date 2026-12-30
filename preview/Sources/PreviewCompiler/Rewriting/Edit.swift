import SwiftSyntax

struct Edit { let range: Range<Int>, text: String }

func apply(_ edits: [Edit], to s: String) -> String {
    var b = Array(s.utf8)
    for e in edits.sorted(by: { $0.range.lowerBound > $1.range.lowerBound }) {
        b.replaceSubrange(e.range, with: e.text.utf8)
    }
    return String(decoding: b, as: UTF8.self)
}
