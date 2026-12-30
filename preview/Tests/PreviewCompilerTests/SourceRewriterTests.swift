import Foundation
import Testing

@testable import PreviewCompiler

@Suite struct SourceRewriterTests {
    private func lines(_ text: String) -> Int { text.split(separator: "\n", omittingEmptySubsequences: false).count }

    @Test func appleImportsBecomeOurModule() {
        let source = "import UIKit\nimport Combine\nimport MyKit\nlet c = UIKit.UIColor.red\n"
        #expect(
            SourceRewriter(file: 0, source: source).rewritten()
                == "import SwiftUI\nimport SwiftUI\nimport MyKit\nlet c = SwiftUI.UIColor.red\n")
    }

    @Test func platformChecksAnswerAsIOS() {
        let source = "#if os(iOS) && canImport(UIKit)\nlet a = 1\n#elseif os(macOS)\nlet a = 2\n#endif\n"
        #expect(
            SourceRewriter(file: 0, source: source).rewritten()
                == "#if true && true\nlet a = 1\n#elseif false\nlet a = 2\n#endif\n")
    }

    @Test func findsTheAppAndRemovesItsMainAttribute() {
        let rewriter = SourceRewriter(file: 0, source: "@main struct Shop: App {}")
        #expect(rewriter.found.app == "Shop")
        #expect(!rewriter.rewritten().contains("@main"))
    }

    @Test func previewsBecomeViewsOnTheSameLines() {
        let source = """
            #Preview("Two") {
                @Previewable @State var n = 2
                Text("\\(n)")
            }
            let after = 0
            """
        let rewriter = SourceRewriter(file: 3, source: source)
        let result = rewriter.rewritten()
        #expect(rewriter.found.previews.map(\.name) == ["Two"])
        #expect(result.contains("struct __Preview_3_0: View"))
        #expect(lines(result) == lines(source))
        #expect(result.split(separator: "\n", omittingEmptySubsequences: false).last == "let after = 0")
    }

    @Test func previewsKeepTheirTraitsAndQueries() {
        let source = """
            internal import SwiftData
            #Preview("Notes", traits: .landscapeLeft, .modifier(Example())) {
                @Previewable @Query var notes: [Note]
                NoteList(notes: notes)
            }
            """
        let result = SourceRewriter(file: 0, source: source).rewritten()
        #expect(result.contains("@Query<Note, [Note]> var notes: [Note]; var body"))
        #expect(result.contains("_previewed(AnyView(content), .landscapeLeft, .modifier(Example()))"))
        #expect(!result.contains("internal"))
        #expect(lines(result) == lines(source))
    }

    @Test func selectorsCarryTheirMethod() {
        let source = """
            final class Clock: NSObject {
                lazy var link = CADisplayLink(target: self, selector: #selector(tick(_:)))
                let other = #selector(Clock.stop)
                @objc func tick(_ link: CADisplayLink) {}
                @objc(stopNow) func stop() {}
            }
            """
        let result = SourceRewriter(file: 0, source: source).rewritten()
        #expect(result.contains(#"selector: Selector("tick(_:)", Self.tick(_:))"#))
        #expect(result.contains(#"let other = Selector("stop", Clock.stop)"#))
        #expect(!result.contains("@objc"))
    }

    @Test func anAppsOwnTypeMayHaveTheNameOfAFramework() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: folder) }
        let (own, user) = (folder.appendingPathComponent("a.swift"), folder.appendingPathComponent("b.swift"))
        try "final class Speech { static let shared = Speech() }".write(to: own, atomically: true, encoding: .utf8)
        try "struct Settings { enum Photos {} }; let all = (Speech.shared, Photos.PHAsset.self)".write(
            to: user, atomically: true, encoding: .utf8)
        let sources = try PreparedSources([own, user], in: folder)
        #expect(sources.text.values.contains { $0.hasSuffix("let all = (Speech.shared, SwiftUI.PHAsset.self)") })
    }

    @Test func functionsOfCStayThat() {
        let source = "typealias Two = (@convention(block) () -> Void, @convention(c) () -> Void)"
        #expect(
            SourceRewriter(file: 0, source: source).rewritten()
                == "typealias Two = ( () -> Void, @convention(c) () -> Void)")
    }

    @Test(arguments: [
        ("import CryptoKit\nlet key = SymmetricKey(size: .bits256)", true),
        ("import struct CryptoKit.SymmetricKey", true),
        ("import CryptoKit\nlet hash = SHA256.hash(data: data)", false),
    ]) func onlyKeysAndCiphersNeedAPackage(source: String, encrypts: Bool) {
        #expect(SourceRewriter(file: 0, source: source).found.encrypts == encrypts)
    }

    @Test func classesOverrideMethodsOfExtensions() {
        let source = """
            extension Card { @objc func open(at place: Int) -> Bool { true } }
            class Lid: Card { override func open(at place: Int) -> Bool { super.open(at: place + 1) } }
            """
        let first = SourceRewriter(file: 0, source: source)
        #expect(first.found.messages.needed == ["open(at:)"])
        let result = SourceRewriter(file: 0, source: source, overrides: first.found.messages.needed).rewritten()
        #expect(result.contains("own._own_open(at: place)"))
        #expect(result.contains("func _parent_open(at place: Int) -> Bool { true }"))
        #expect(result.contains("class Lid: Card, @preconcurrency _Overrides_open_at__ {"))
        #expect(result.contains("super._parent_open(at: place + 1)"))
        #expect(!result.contains("override"))
        #expect(result.split(separator: "\n").count == 2)
    }

    @Test func emptyAttributedStringsAreMadeFromAString() {
        let source =
            "let a = NSAttributedString(), b = NSMutableAttributedString(), c = NSAttributedString(string: \"x\")"
        #expect(
            SourceRewriter(file: 0, source: source).rewritten()
                == "let a = NSAttributedString(string: \"\"), b = NSMutableAttributedString(), c = NSAttributedString(string: \"x\")"
        )
    }

    @Test func packageTypesComeBeforeApples() {
        let source = "import Logging\nimport os\nlet log = Logger(label: \"a\")"
        let result = SourceRewriter(file: 0, source: source, clashes: ["Logging": ["Logger": "struct"]]).rewritten()
        #expect(
            result == "import Logging; import struct Logging.Logger\nimport SwiftUI\nlet log = Logger(label: \"a\")")
    }

    @Test func findsWhatAModuleOffers() {
        let source = """
            public struct Logger { public enum Level {} }
            struct Hidden {}
            #if os(macOS)
            public class Window {}
            #endif
            public protocol Cancellable {}
            func find() { _ = dlsym(nil, "SOME_NAME") }
            """
        let found = SourceRewriter(file: 0, source: source).found
        #expect(found.publicTypes == ["Logger": "struct", "Cancellable": "protocol"])
        #expect(found.symbols == ["SOME_NAME"])
    }

    @Test func optionalDelegateMethodsAreAlwaysThere() {
        let source = "(delegate as? URLSessionTaskDelegate)?.urlSession?(session, didCreateTask: task)\nonTap?(1)"
        #expect(
            SourceRewriter(file: 0, source: source).rewritten()
                == "(delegate as? URLSessionTaskDelegate)?.urlSession(session, didCreateTask: task)\nonTap?(1)")
    }

    @Test func entriesBecomeEnvironmentKeys() {
        let source = "extension EnvironmentValues { @Entry var size = 3 }"
        let result = SourceRewriter(file: 0, source: source).rewritten()
        #expect(result.contains("private struct __Key_size: EnvironmentKey"))
        #expect(result.contains("static var defaultValue: Int { 3 }"))
    }

    @Test func focusedValuesHaveTheTypeInsideTheOptional() {
        let source = "extension FocusedValues { @Entry var note: Binding<String>? }"
        #expect(SourceRewriter(file: 0, source: source).rewritten().contains("typealias Value = Binding<String>"))
    }

    @Test func aModelMayHaveAnEmptyInitializer() {
        let source = "@Model final class Note { var text = \"\"; init() {} }"
        #expect(SourceRewriter(file: 0, source: source).rewritten().contains("init() { _made() }"))
    }

    @Test func generableBecomesAProtocol() {
        let source = """
            import FoundationModels
            @Generable struct Recipe { @Guide(description: "Short") var name: String }
            @Generable enum Course: String { case main }
            """
        let result = SourceRewriter(file: 0, source: source).rewritten()
        #expect(result.contains("struct Recipe: Generable {  var name: String }"))
        #expect(result.contains("enum Course: String, Generable {"))
    }

    @Test func modifierUsesLeaveOutCodeThatIsOffOnIOS() {
        let source = """
            #if os(macOS)
            let a = Text("a").help("x")
            #else
            let a = Text("a").bold()
            #endif
            """
        #expect(SourceRewriter(file: 0, source: source).found.modifierUses.map(\.name) == ["bold"])
        #expect(SourceRewriter(file: 0, source: source).found.modifierUses.map(\.line) == [4])
    }

    @Test func droppingAModifierKeepsLineNumbers() {
        let source = "Text(\"a\")\n    .glow(\n        radius: 2)\n    .bold()\n"
        #expect(dropModifier("glow", line: 2, column: 6, in: source) == "Text(\"a\")\n    \n\n    .bold()\n")
        #expect(dropModifier("shine", line: 2, column: 6, in: source) == nil)
    }

    @Test func keepsWhatComesBeforeAnImport() {
        let source = "@_exported import UIKit\npublic import struct Foundation.URL\nimport Kit\n"
        let rewriter = SourceRewriter(file: 0, source: source)
        #expect(rewriter.rewritten() == "@_exported import SwiftUI\npublic import SwiftUI\nimport Kit\n")
        #expect(rewriter.found.imports == ["UIKit", "Foundation", "Kit"])
    }

    @Test func leavesQuestionsAboutPackagesToTheCompiler() {
        let source = "#if canImport(Glibc) || canImport(Kit)\nlet a = 1\n#endif\n"
        let expected = "#if false || canImport(Kit)\nlet a = 1\n#endif\n"
        #expect(SourceRewriter(file: 0, source: source).rewritten() == expected)
        #expect(SourceRewriter(file: 0, source: source, isIOS: false).rewritten() == source)
    }

    @Test func pointsNSLocalizedStringAtOurs() {
        let source = "let a = String(format: NSLocalizedString(\"%d days\", comment: \"\"), 1)"
        let expected = "let a = String(_localizedFormat: _NSLocalizedString(\"%d days\", comment: \"\"), 1)"
        #expect(SourceRewriter(file: 0, source: source).rewritten() == expected)
    }

    /// A color of the asset catalog would otherwise be declared twice.
    @Test func findsTheColorsAnAppNames() {
        let source = """
            extension Color { static let card = Color("card"); static var ink: Color { .black } }
            extension Shape { static var tile: Int { 1 } }
            """
        #expect(SourceRewriter(file: 0, source: source).found.colors == ["card", "ink"])
    }
}
