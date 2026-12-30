import Foundation
import Testing
import Videos

@Suite struct ModifierTests {
    @Test func modifiersThatManyAppsUse() async throws {
        try await withApp("Tests/Apps/Modifiers.swift") { page in
            // The list starts at its end, and stays there when it grows.
            try await page.waitFor("Message 19")
            try await page.tap("Add")
            let last = try await page.place(of: "Message 20")
            let field = try await page.place(named: "Name")
            #expect(field.y - last.y < 50)
            #expect(try await !page.texts().contains("Secret"))
            #expect(try await page.texts().contains("Milk, 2 liters"))
            #expect(
                try await page.isTrue(
                    "document.querySelector('#root [role=heading]').ariaDescription === 'Says what this is'"))
            // As a keyboard or a screen reader presses it.
            _ = try await page.evaluate("document.querySelector('#root button[aria-label=Press]').click()")
            try await page.waitFor("Pressed")
            // Scrolling takes the caret away.
            try await page.tap(field)
            try await page.waitFor("Typing")
            try await page.drag(from: last, by: CGSize(width: 0, height: 60))
            try await page.waitFor("Not typing")
        }
    }

    /// Halfway between the 60 x 40 box at the top left and the 200 x 100 one at the bottom right, both views are
    /// 130 x 70 with their middles at 115, 85 of 300 x 200.
    @Test func matchedViewsTakeEachOthersPlace() async throws {
        try await withApp("Tests/Apps/Modifiers.swift") { page in
            let start = try await page.place(of: "Start")
            func isOrange(_ x: CGFloat, _ y: CGFloat) async throws -> Bool {
                try await page.isOrange(at: CGPoint(x: start.x - 30 + x, y: start.y - 20 + y))
            }
            try await page.tap("Move")
            try await page.advance(milliseconds: 1000)
            #expect(try await isOrange(170, 112))
            #expect(try await isOrange(60, 58))
            #expect(try await !isOrange(30, 30))
            #expect(try await !isOrange(200, 150))
            _ = try await page.place(of: "End")
            #expect(try await isOrange(290, 190))
            #expect(try await !isOrange(60, 58))
        }
    }

    /// Halfway, a number counts, a shake is all the way at the side although it ends where it began, and a slice is
    /// half a circle.
    @Test func viewsThatAnimateThemselvesAreBuiltForEveryFrame() async throws {
        try await withApp("Tests/Apps/Steps.swift") { page in
            let button = try await page.place(of: "Go")
            let top = try await page.place(of: "0%")
            try await page.tap("Go")
            try await page.advance(milliseconds: 1000)
            #expect(try await page.texts().contains("Count 50"))
            #expect(try await page.texts().contains("50%"))
            let shaken = CGPoint(x: button.x, y: top.y + 15 + 20 + 20)
            #expect(try await page.isOrange(at: CGPoint(x: shaken.x + 50, y: shaken.y)))
            #expect(try await !page.isOrange(at: CGPoint(x: shaken.x - 10, y: shaken.y)))
            let slice = CGPoint(x: button.x, y: shaken.y + 20 + 20 + 50)
            #expect(try await page.isOrange(at: CGPoint(x: slice.x - 30, y: slice.y + 20)))
            #expect(try await !page.isOrange(at: CGPoint(x: slice.x, y: slice.y - 20)))
            try await page.waitFor("Count 100")
            #expect(try await page.isOrange(at: shaken))
            #expect(try await page.isOrange(at: CGPoint(x: slice.x, y: slice.y - 20)))
        }
    }

    /// The distances are those of iOS 27.2.
    @Test func listsHaveTheSpacingOfTheApp() async throws {
        try await withApp("Tests/Apps/ListSpacing.swift") { page in
            func gap(_ first: String, _ second: String) async throws -> CGFloat {
                try await page.place(of: second).y - page.place(of: first).y
            }
            #expect(try await abs(gap("Row 01", "Row 10") - 64) < 0.5)
            try await page.tap("Next 0")
            #expect(try await abs(gap("Row 01", "Row 10") - 97.3) < 0.5)
            #expect(try await !page.isTrue("document.querySelector('#screen').hasAttribute('data-no-status')"))
            try await page.tap("Next 1")
            #expect(try await abs(gap("Row 00", "Row 01") - 60) < 0.5)
            #expect(try await page.isTrue("document.querySelector('#screen').hasAttribute('data-no-status')"))
        }
    }
}

extension Browser {
    /// Whether the screen is orange at a point of the page.
    fileprivate func isOrange(at point: CGPoint) async throws -> Bool {
        let picture = try #require(Picture(png: try await screenshot(scale: 1 / Self.scale)))
        let corner = try await corner()
        let color = picture.color(x: Int(point.x - corner.x), y: Int(point.y - corner.y))
        return Int(color[0]) - Int(color[2]) > 60
    }
}
