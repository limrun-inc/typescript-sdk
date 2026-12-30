import Foundation
import Testing

/// What a finger reaches, as in Specs/Interaction/Touches.md.
@Suite struct TouchTests {
    @Test func fingersReachWhatIsDrawn() async throws {
        try await withApp("Tests/Apps/Touches.swift") { page in
            /// Taps next to the middle of a text and says what noticed it.
            func tap(_ text: String, _ x: Double, _ y: Double = 0) async throws -> String {
                let place = try await page.place(of: text)
                try await page.tap(CGPoint(x: place.x + x, y: place.y + y))
                try await page.settle()
                let last = try await page.texts().first { $0.hasPrefix("Last: ") }
                return String(last?.dropFirst(6) ?? "")
            }
            try await page.waitFor("Last: nothing")
            // Nothing is drawn between the ends of a row, so a gesture needs a shape there. So does a plain button.
            #expect(try await tap("row", 100) == "nothing")
            #expect(try await tap("shaped", 100) == "shaped")
            #expect(try await tap("row", 0) == "row")
            #expect(try await tap("plain", 100) == "row")
            #expect(try await tap("bare", 100) == "row")
            #expect(try await tap("usual", 100) == "usual")
            #expect(try await tap("plain", 0) == "plain")
            #expect(try await tap("empty", 100) == "canvas")
            #expect(try await tap("bare", 0) == "bare")
            // The corner of a square with a round shape is 25 points away from the circle.
            #expect(try await tap("circle", 58, 58) == "bare")
            // A finger 10 points away still means the view, unless it is on another one.
            #expect(try await tap("circle", 50, 50) == "circle")
            #expect(try await tap("ring", 0, -30) == "ring")
            #expect(try await tap("front", 30) == "back")
        }
    }
}
