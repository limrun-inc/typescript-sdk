import Testing

@Suite struct CoreDataTests {
    private func open(_ page: String, _ work: @escaping (Browser) async throws -> Void) async throws {
        try await withApp("Tests/Apps/CoreData") { browser in
            try await browser.tap(page)
            try await work(browser)
        }
    }

    /// The lines are what the same file, Tests/Apps/CoreData/Rules.swift, says with Apple's Core Data on macOS.
    @Test func answersAsApplesCoreData() async throws {
        try await open("Rules") { page in
            for line in [
                "defaults 9.5 true false true 0", "ordered Oslo Bergen Fjord", "removed Oslo Bergen true",
                "inserted Fjord Oslo Bergen true 2", "tags 2 true blue", #"sorted ["cold", "far"]"#, "places 3",
                "found 3 1 3 0 3 1", "clash 133021", "merged 2 blue true", "sum 6", #"first Trip ["Norway"]"#,
                #"changed ["title"] Norway"#,
                "back Norway false", "deleted 0 0", "missing 1570", "unsaved true",
            ] { try await page.waitFor(line) }
        }
    }

    @Test func viewsFollowTheContext() async throws {
        try await open("Trips") { page in
            try await page.tap("Add two")
            try await page.waitFor("All Oslo Rome")
            try await page.waitFor("open 2")
            try await page.waitFor("Heard +0 +1")
            try await page.tap("Rome is open")
            try await page.waitFor("Rome is done")
            try await page.waitFor("done 1, open 1")
            try await page.waitFor("Heard +0 +1 ~1")
            try await page.tap("Turn around")
            try await page.waitFor("All Rome Oslo")
            try await page.tap("Only Rome")
            try await page.waitFor("All Rome")
            try await page.tap("Delete Rome")
            try await page.waitForNo("All Rome")
            try await page.waitFor("open 1")
            try await page.waitFor("Heard +0 +1 ~1 -1")
        }
    }
}
