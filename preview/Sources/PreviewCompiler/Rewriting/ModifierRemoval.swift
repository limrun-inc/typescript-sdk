import SwiftParser
import SwiftSyntax

/// Removes one modifier call, keeping line numbers, and returns the new text.
func dropModifier(_ name: String, line: Int, column: Int, in text: String) -> String? {
    final class Finder: SyntaxVisitor {
        let name: String, line: Int, column: Int, conv: SourceLocationConverter
        var best: (Int, Edit)?
        init(_ n: String, _ l: Int, _ c: Int, _ v: SourceLocationConverter) {
            name = n
            line = l
            column = c
            conv = v
            super.init(viewMode: .sourceAccurate)
        }
        override func visit(_ n: FunctionCallExprSyntax) -> SyntaxVisitorContinueKind {
            if let m = n.calledExpression.as(MemberAccessExprSyntax.self), m.base != nil,
                m.declName.baseName.text == name
            {
                let l = conv.location(for: m.declName.positionAfterSkippingLeadingTrivia)
                let d = abs(l.line - line) * 1000 + abs(l.column - column)
                if d < 1000, d < best?.0 ?? .max {
                    let a = m.period.positionAfterSkippingLeadingTrivia
                    let b = n.endPositionBeforeTrailingTrivia
                    best = (d, Edit(range: a.utf8Offset..<b.utf8Offset, text: ""))
                }
            }
            return .visitChildren
        }
    }
    let tree = Parser.parse(source: text)
    let f = Finder(name, line, column, SourceLocationConverter(fileName: "", tree: tree))
    f.walk(tree)
    guard let e = f.best?.1 else { return nil }
    let gone = Array(text.utf8)[e.range].filter { $0 == 10 }.count
    return apply([Edit(range: e.range, text: String(repeating: "\n", count: gone))], to: text)
}
