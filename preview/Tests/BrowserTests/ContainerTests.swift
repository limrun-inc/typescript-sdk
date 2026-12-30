import Testing
import Videos

@Suite struct ContainerTests {
    @Test func containersTakeTheirContentApart() async throws {
        try await withApp("Tests/Apps/Containers.swift") { page in
            try await page.waitFor("Cards: 4")
            try await page.tap(label: "Add 3")
            try await page.waitFor("Cards: 5")
            try await page.waitFor("Dan")

            let texts = try await page.texts()
            let sections = Array(texts[try #require(texts.firstIndex(of: "Loose"))...].prefix(12))
            #expect(
                sections == [
                    "Loose", "Fruit", "(2)", "Fig", "Plum", "Greens", "(1)", "Leek", "Fresh", "One", "—", "Two",
                ])

            let first = try await page.place(of: "Tile 0")
            for (i, x, y) in [(1, 70.0, 0.0), (2, 0, 30), (3, 70, 30)] {
                let tile = try await page.place(of: "Tile \(i)")
                #expect(abs(tile.x - first.x - x) < 1 && abs(tile.y - first.y - y) < 1)
            }

            // Letters keep their color next to a picture.
            let letters = try await page.place(of: "Letters 📚")
            let corner = try await page.corner()
            let picture = try #require(try await Picture(png: page.screenshot(scale: 1 / Browser.scale)))
            let isRed = (-36 ... -4).contains { dx in
                (-6...6).contains { dy in
                    let c = picture.color(x: Int(letters.x - corner.x) + dx, y: Int(letters.y - corner.y) + dy)
                    return c[0] > 180 && c[1] < 130 && c[2] < 130
                }
            }
            #expect(isRed)

            let before = try await page.place(of: "Move")
            try await page.tap(label: "Move")
            try await page.waitUntil("Move has moved") { try await page.place(of: "Move").x == before.x + 60 }
        }
    }
}
