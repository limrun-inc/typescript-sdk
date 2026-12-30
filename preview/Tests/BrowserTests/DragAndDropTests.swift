import Foundation
import Testing

/// Measured on iOS 27.2: see Specs/Interaction/DragAndDrop.md.
@Suite struct DragAndDropTests {
    @Test func viewsGoWhereTheyAreDropped() async throws {
        try await withApp("Tests/Apps/DragAndDrop.swift") { page in
            try await page.waitFor("Got nothing")
            let apple = try await page.place(of: "Apple")
            let got = try await page.place(of: "Got nothing")
            func carry(_ start: CGPoint, to end: CGPoint, held: () async throws -> Void = {}) async throws {
                try await page.drag(
                    from: start, by: CGSize(width: end.x - start.x, height: end.y - start.y), after: 400, held: held)
                try await page.advance(milliseconds: 600)
            }

            // The place is in the view it was dropped on.
            try await carry(apple, to: CGPoint(x: got.x + 10, y: got.y + 20))
            try await page.waitFor("Got Apple")
            try await page.waitFor("Said 110 80")

            // Without holding first, nothing is dragged.
            try await page.drag(
                from: try await page.place(of: "Pear"), by: CGSize(width: got.x - apple.x, height: got.y - apple.y))
            #expect(try await page.texts().contains("Got Apple"))

            // The app's own picture follows the finger, and is gone when nothing takes it.
            let pear = try await page.place(of: "Pear")
            try await carry(pear, to: CGPoint(x: pear.x, y: pear.y - 70)) { try await page.waitFor("Pear!") }
            try await page.waitForNo("Pear!")
            #expect(try await page.texts().contains("Got Apple"))

            // A button is still a button.
            try await page.tap("Tap 0")
            try await page.waitFor("Tap 1")

            // Held for longer without moving, a menu opens in place of the drag.
            try await carry(apple, to: apple) { try await page.advance(milliseconds: 300) }
            try await page.tap("Eat")
            try await page.waitFor("Said eaten")

            // Another way to take the same thing.
            try await carry(pear, to: try await page.place(of: "Said eaten"))
            try await page.waitFor("Said loaded Pear")

            // The rows make room, and what is dropped goes there. Rows can be dragged as well.
            let two = try await page.place(of: "Two")
            try await carry(apple, to: CGPoint(x: apple.x, y: two.y + 15))
            #expect(try await page.texts().suffix(4) == ["One", "Apple", "Two", "Three"])
            try await carry(try await page.place(of: "Two"), to: got)
            try await page.waitFor("Got Two")

            // The others make room while one of them is dragged over them.
            let (a, c) = (try await page.place(of: "A"), try await page.place(of: "C"))
            try await carry(a, to: c)
            let (first, last) = (try await page.place(of: "B"), try await page.place(of: "A"))
            #expect(abs(first.x - a.x) < 1 && abs(last.x - c.x) < 1)
        }
    }
}
