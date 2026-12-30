import Foundation
import Testing

@Suite struct PlaceTests {
    /// Loads the app again as after an edit.
    private func rebuild(_ page: Browser) async throws {
        _ = try await page.evaluate("import('/loader/place.js').then(place => place.keepPlace())")
        guard let address = try await page.evaluate("location.href") as? String, let url = URL(string: address) else {
            throw Browser.Problem(description: "The page has no address")
        }
        try await page.open(url)
    }

    @Test func anEditKeepsScreensAndState() async throws {
        try await withApp("Tests/Apps/Places.swift") { page in
            try await page.tap("Trip 5")
            try await page.waitFor("Stars: 3")
            try await page.tap("Add a star")
            try await page.waitFor("Stars: 4")
            try await page.tap("Notes")
            try await page.waitFor("Sorted by name")
            try await page.tap("Sort by date")
            try await page.waitFor("Sorted by date")

            try await rebuild(page)
            try await page.waitFor("Sorted by date")
            try await page.tap(label: "Back")
            try await page.waitFor("Stars: 4")
        }
    }

    /// These structs cannot write themselves down, and an enum with a value inside cannot be written down at all.
    @Test func anEditKeepsPlainStructs() async throws {
        try await withApp("Tests/Apps/Kept.swift") { page in
            try await page.tap("Change")
            try await page.waitFor("Kind special(4)")
            try await rebuild(page)
            try await page.waitFor("Oat milk true [\"a 1.5\", \"none 2.0\"]")
            try await page.waitFor("Bread false []")
            try await page.waitFor("Chosen Bread")
            try await page.waitFor("Kind plain")
            #expect(await page.console.contains { $0.contains("Kind in ContentView") })
        }
    }

    /// What a sheet shows, by the button that opens it.
    @Test(arguments: [
        ("Add", "New cake"), ("Cake", "Cake Lemon"), ("Ask", "Sure?"), ("Kitchen", "Kitchen 5"),
        ("Shelf", "Shelf Nut of 2"),
    ]) func anEditKeepsSheets(button: String, shown: String) async throws {
        try await withApp("Tests/Apps/KeptSheets.swift") { page in
            try await page.tap(button)
            try await page.waitFor(shown)
            try await rebuild(page)
            try await page.waitFor(shown)
            if button == "Kitchen" {
                #expect(await page.console.contains { $0.contains("Kitchen.page in SheetsHome") })
            }
        }
    }

    @Test func aRestartBeginsAgain() async throws {
        try await withApp("Tests/Apps/Places.swift") { page in
            try await page.tap("Settings")
            try await page.waitFor("Nothing to set")
            try await rebuild(page)
            try await page.waitFor("Nothing to set")
            _ = try await page.evaluate("location.reload()")
            try await page.waitFor("Trip 5")
        }
    }
}
