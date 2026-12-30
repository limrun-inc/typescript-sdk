import Foundation
import Testing
import Videos

@Suite struct ToolbarTests {
    @Test func itemsStandWhereTheyDoOnIOS() async throws {
        try await withApp("Tests/Apps/Toolbars.swift") { page in
            let corner = try await page.corner()
            // The centers on iOS 27.2: see Specs/Navigation/Toolbars.md.
            let places: [(String, CGFloat, CGFloat)] = [
                ("One", 48, 84), ("Two", 125, 84), ("Love", 247, 84), ("Star", 305, 84), ("Accept", 364, 84),
                ("Text", 175, 822), ("Add", 233, 822),
            ]
            for (name, x, y) in places {
                let place = try await page.place(named: name)
                #expect(abs(place.x - corner.x - x) < 2 && abs(place.y - corner.y - y) < 2, "\(name) at \(place)")
            }
            let picture = try #require(try await Picture(png: page.screenshot(scale: 1 / Browser.scale)))
            // Confirming with an icon is filled with the tint, and what a spacer parts has a gap in between.
            let filled = picture.color(x: 364, y: 68)
            #expect(filled[0] < 60 && filled[2] > 200)
            for name in ["Star", "Accept", "Two", "Add"] {
                try await page.tap(page.place(named: name))
                try await page.waitFor("Tapped \(name.lowercased())")
            }
        }
    }
}
