import Foundation
import Testing
import Videos

/// Where things are is measured on iOS 27.2: see Specs/Navigation/Search.md and Specs/Navigation/BarColors.md.
@Suite struct SearchTests {
    @Test func searchesInAStackAndInATab() async throws {
        try await withApp("Tests/Apps/Searching.swift") { page in
            let corner = try await page.corner()
            func height(_ name: String) async throws -> Double {
                Double(try await page.place(named: name).y - corner.y)
            }
            /// The color at the left edge of the screen.
            func edge(_ y: Int) async throws -> [Int] {
                let picture = try #require(try await Picture(png: page.screenshot(scale: 1 / Browser.scale)))
                return picture.color(x: 4, y: y).prefix(3).map { Int($0) }
            }
            // The color covers the bar and the large title, and ends there.
            #expect(try await edge(160)[2] < 80)
            #expect(try await edge(175)[2] > 200)

            #expect(try await abs(height("Search") - 822) < 2)
            try await page.tap(page.place(named: "Search"))
            try await page.waitFor("Type a name")
            #expect(try await abs(height("Recent") - 88) < 3)
            #expect(try await !page.texts().contains("Apple"))
            #expect(try await edge(20)[2] > 200)

            // A suggestion fills the field, and what it finds shows with the scopes above it.
            try await page.tap("Recent")
            try await page.waitFor("Stop")
            try await page.waitForNo("Apple")
            #expect(try await abs(height("Small") - 80) < 2)
            #expect(try await abs(height("Close") - 822) < 2)
            try await page.tap("Small")
            try await page.waitFor("Searched for nothing, size 1")
            try await page.tap(page.place(named: "Search"))
            try await page.pressReturn()
            try await page.waitFor("Searched for banana, size 1")

            // Stopping empties the field.
            try await page.tap("Stop")
            try await page.waitFor("Apple")
            try await page.waitForNo("Small")

            // In a tab the field takes the place of the bar.
            try await page.tap("Move")
            try await page.waitFor("Other")
            try await page.tap(page.place(named: "Search"))
            try await page.waitFor("Type a name")
            #expect(try await abs(height("Close") - 84) < 2)
            try await page.tap("Recent")
            try await page.waitForNo("Apple")
            #expect(try await abs(height("Small") - 134) < 2)
            try await page.tap(page.place(named: "Close"))
            try await page.waitFor("Apple")
        }
    }
}
