import Foundation
import Testing

/// What text views say about their text is what iOS 27.2 told the same app: see Specs/Platform/UIKitText.md.
@Suite struct WritingTests {
    @Test func textViewsPlaceLettersAndHearAboutTyping() async throws {
        try await withApp("Tests/Apps/Writing.swift") { page in
            try await page.tap("Judge")
            try await page.waitFor("has text: false")
            let said = try await page.texts()
            for line in [
                "own size: -1.0x-1.0", "own size still: 132.3x54.3", "fits 90: 88.3x73.3", "content: 240.0x55.0",
                "caret 0: 4.0 7.0 2.0 21.1", "nearest: 5", #"set text: select 4+0 -> "One\n""#,
                #"insert: select 2+0, change -> "Ox\n""#, #"delete: select 1+0, change -> "O\n""#,
                #"replace: select 2+0, change -> "Tw\n""#, #"refused insert: select 3+0, change -> "Twx\n""#,
                "typed font: 0+1=16.0 1+1=30.0 2+3=16.0", "styled: 0+2=10.0 2+3=20.0", "fresh: 0+5=20.0",
                "indent 0: 14.0 7.0 2.0 21.1", "indent 39: 14.0 45.2 2.0 21.1", "content: 240.0x157.0",
                "caret inset: 11.0 0.0 2.0 21.1", "content: 240.0x24.0",
                #"deleted below the caret: select 2+0, change -> "So""#,
            ] { #expect(said.contains(line), "\(line)") }

            try await page.tap("Start list")
            try await page.tap(page.place(named: "Paper"))
            try await page.type("b")
            try await page.pressReturn()
            try await page.type("c")
            try await page.type("!")
            try await page.tap("Heard")
            try await page.waitFor(
                """
                should 3+0 'b', select 4+0, change, should 4+0 '\n', select 7+0, change, \
                should 7+0 'c', select 8+0, change, should 8+0 '!' -> "- ab\\n- c"
                """)
        }
    }
}
