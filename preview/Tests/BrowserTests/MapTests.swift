import Foundation
import Testing

/// Maps as in Specs/Platform/Maps.md.
@Suite struct MapTests {
    @Test func aMapMovesAndAnswers() async throws {
        try await withApp("Tests/Apps/Maps.swift") { page in
            try await page.waitFor("Shows 37.3348,-122.0090 41")
            // Where iOS has them: 95 points right of the middle and 80 above it.
            let marker = try await page.place(of: "Park")
            let cafe = try await page.place(of: "Cafe")
            #expect(abs(cafe.x - marker.x - 95) < 1 && abs(marker.y - cafe.y - 64.8) < 1)

            let ground = CGPoint(x: marker.x, y: marker.y - 11)
            // The balloon stands on its place.
            try await page.tap(CGPoint(x: ground.x, y: ground.y - 19.5))
            try await page.waitFor("Chosen: park")
            #expect(try await page.texts().contains("Tapped 37.3358,-122.0090"))
            try await page.tap(CGPoint(x: ground.x - 100, y: ground.y + 100))
            try await page.waitFor("Chosen: none")
            #expect(try await page.texts().contains("Tapped 37.3298,-122.0153"))

            try await page.drag(from: CGPoint(x: ground.x - 100, y: ground.y + 100), by: CGSize(width: 50.7, height: 0))
            try await page.waitFor("Shows 37.3348,-122.0116 41")
            #expect(try await page.texts().contains("By a person: yes"))

            try await page.tap(label: "Go to the cafe")
            try await page.waitFor("Shows 37.3388,-122.0030 10")
            #expect(try await page.texts().contains("By a person: no"))
            try await page.tap(label: "Find me")
            try await page.waitFor("Location: denied")
        }
    }

    @Test func routesAndPinsLieOnUIKitsMap() async throws {
        try await withApp("Tests/Apps/Routes.swift") { page in
            for line in [
                "Point 155841695 100643438", "Rect 149130 98875", "Circle 1779", "Middle 41.0500 29.1000",
                "Starts at 0 83 of 100", "Start",
            ] { try await page.waitFor(line) }
            // The title is 11 points below the start. The ride ends as far north, with 50 points free on both sides.
            let title = "[...document.querySelectorAll('#root p')].find(p => p.textContent === 'Start')"
            let middle = "(r => [r.x + r.width / 2, r.y + r.height / 2])(\(title).getBoundingClientRect())"
            let place = try #require(try await page.evaluate(middle) as? [Double])
            try await page.tap(CGPoint(x: place[0] + 200, y: place[1] - 11))
            try await page.waitFor("Chosen End")
            try await page.tap("Clear")
            try await page.waitForNo("Start")
        }
    }
}
