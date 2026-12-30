import Foundation
import Testing

/// The numbers are measured on iOS 27.2: see Specs/Scrolling/Targets.md.
@Suite struct SnappingTests {
    @Test func stopsAtViewsAndSaysWhatItDoes() async throws {
        try await withApp("Tests/Apps/Snapping.swift") { page in
            try await page.waitFor("Shows nothing")
            try await page.waitFor("Offset -20 of 5,904")
            try await page.waitFor("Container 362")

            // Too short a drag goes back, a longer one goes to the next card.
            let card = try await page.place(of: "Card 0")
            func drag(_ distance: Double) async throws {
                // Held still before letting go, so it has no speed.
                try await page.drag(from: card, by: CGSize(width: -distance, height: 0)) {
                    try await page.advance(milliseconds: 300)
                }
            }
            try await drag(120)
            try await page.waitFor("interacting decelerating idle")
            try await page.waitFor("Offset -20 of 5,904")
            try await page.waitFor("Shows 0")
            try await drag(200)
            try await page.waitFor("Offset 276 of 5,904")
            try await page.waitFor("Shows 1")

            // However fast, it stops one card after the closest one when the finger lifts.
            try await page.drag(from: card, by: CGSize(width: -120, height: 0))
            try await page.waitFor("Offset 572 of 5,904")

            try await page.tap("Clear")
            try await page.tap("Card five")
            try await page.waitFor("animating idle")
            try await page.waitFor("Offset 1,460 of 5,904")

            try await page.tap("Row ten")
            try await page.waitFor("Row 10")
            try await page.tap("Bottom")
            try await page.waitFor("Row 39")
            try await page.waitFor("Moved by hand: no")
            let row = try await page.place(of: "Row 39")
            try await page.drag(from: row, by: CGSize(width: 0, height: 60))
            try await page.waitFor("Moved by hand: yes")
        }
    }
}
