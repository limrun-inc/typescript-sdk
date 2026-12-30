import Foundation
import Testing

/// The same app says the same on iOS 27.2: see Specs/Platform/UIKitCollections.md.
@Suite struct CollectionTests {
    @Test func layoutsHaveThePlacesOfIOS() async throws {
        try await withApp("Tests/Apps/Collections.swift") { page in
            var said = ""
            for _ in 0..<100 where !said.contains("tags") {
                said = try await page.texts().first { $0.hasPrefix("grid") } ?? ""
                try await page.advance(milliseconds: 50)
            }
            for line in [
                "grid 110: 0 0 50 50 | 70 0 50 50 | 141 0 50 50 | 211 0 50 50 | 282 0 50 50 | 352 0 50 50"
                    + " | 0 60 50 50 | 70 60 50 50 | 141 60 50 50",
                "sizes 190: 0 0 180 30 | 222 0 180 30 | 51 40 300 50 | 0 100 180 30 | 222 100 180 30 | 0 140 300 50",
                "across 700: 25 0 100 300 | 0 0 25 700 | 25 400 100 300 | 135 0 100 300",
                "thirds 514: 23 56 106 94 | 191 290 171 20 | 20 0 342 44 | 137 56 106 94 | 251 56 106 94"
                    + " | 23 162 106 94 | 23 366 106 94 | 191 494 171 20 | 20 310 342 44",
                "nested 400: 0 0 268 200 | 268 0 134 100 | 268 100 134 100 | 0 200 268 200 | 268 200 134 100",
                "spread 100: 0 0 90 50 | 104 0 90 50 | 208 0 90 50 | 312 0 90 50 | 0 50 90 50",
                "tags 61: 0 0 52 30 | 60 0 119 30 | 187 0 140 30 | 335 0 55 30 | 0 30 119 30",
            ] { #expect(said.contains(line), "\(line)\n\(said)") }
        }
    }

    @Test func listsAreSelectedAndSwiped() async throws {
        try await withApp("Tests/Apps/Collections.swift") { page in
            try await page.tap("List")
            try await page.waitFor("Bob")
            #expect(abs(try await page.place(of: "Bob").y - page.place(of: "Ada").y - 52) < 1)
            for name in ["Bob", "Cid", "Ada"] { try await page.tap(name) }
            try await page.waitFor("may 1, lit 1, unlit 1, did 1, may 2, may 0, lit 0, unlit 0, not 1, did 0")

            let cid = try await page.place(of: "Cid")
            try await page.drag(from: CGPoint(x: cid.x + 100, y: cid.y), by: CGSize(width: -120, height: 0))
            try await page.advance(milliseconds: 1000)
            try await page.tap(label: "Delete")
            try await page.waitFor(
                "may 1, lit 1, unlit 1, did 1, may 2, may 0, lit 0, unlit 0, not 1, did 0, may 2, gone Cid")
            try await page.advance(milliseconds: 1000)
            #expect(abs(try await page.place(of: "Bob").y - cid.y + 52) < 1)
        }
    }

    @Test func cardsRestInTheMiddle() async throws {
        try await withApp("Tests/Apps/Collections.swift") { page in
            try await page.tap("Cards")
            try await page.waitFor("Card 0")
            let first = try await page.place(of: "Card 0")
            try await page.drag(from: first, by: CGSize(width: -130, height: 0))
            try await page.advance(milliseconds: 2000)
            #expect(abs(try await page.place(of: "Card 1").x - first.x) < 1)

            // Scrolling down takes the cards along, and cells that come up can be tapped.
            try await page.drag(from: page.place(of: "Cell 7"), by: CGSize(width: 0, height: -300))
            try await page.advance(milliseconds: 3000)
            #expect(try await page.texts().contains("Card 1") == false)
            try await page.tap("Cell 25")
            try await page.waitFor("1.25")
        }
    }

    @Test func layoutsOfAppsMoveTheirCells() async throws {
        try await withApp("Tests/Apps/Collections.swift") { page in
            try await page.tap("Tiles")
            try await page.waitFor("Tile 1")
            let (first, second) = (try await page.place(of: "Tile 0"), try await page.place(of: "Tile 1"))
            try await page.waitFor("New")
            try await page.waitForNo("Tile 1")
            try await page.advance(milliseconds: 1000)
            #expect(abs(try await page.place(of: "New").x - first.x) < 1)
            #expect(abs(try await page.place(of: "Tile 0").x - second.x) < 1)
        }
    }
}
