import Foundation
import Testing

/// Charts as in Specs/Drawing/Charts.md.
@Suite struct ChartTests {
    @Test func chartsHaveTheirValuesWhereIOSHasThem() async throws {
        try await withApp("Tests/Apps/Charts.swift") { page in
            try await page.waitFor("bars: 351.0×132.0 43.9 131.6 132.0 88.0")
            let texts = try await page.texts()
            #expect(texts.contains("stack: 353.0×114.7 176.5 76.4"))
            #expect(texts.contains("days: 164.0×102.0 70.3 68.0"))
            // A legend, days from the first on, and axes that end above the largest value.
            for text in ["East", "West", "60", "15"] { #expect(texts.contains(text)) }
            #expect(texts.contains { $0.contains("Mar") && $0.contains("7") })

            // A finger that rests on a bar chooses it until it leaves.
            let pear = try await page.place(of: "Pear")
            try await page.drag(
                from: CGPoint(x: pear.x, y: pear.y - 40), by: CGSize(width: 10, height: 0), after: 300,
                held: { try await page.waitFor("Chosen: Pear") })
            try await page.waitFor("Chosen: none")

            try await page.tap(label: "Sell more figs")
            try await page.waitFor("100")
        }
    }
}
