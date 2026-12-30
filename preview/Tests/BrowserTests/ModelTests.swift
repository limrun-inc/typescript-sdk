import Testing

@Suite struct ModelTests {
    private func open(_ page: String, _ work: @escaping (Browser) async throws -> Void) async throws {
        try await withApp("Tests/Apps/Models.swift") { browser in
            try await browser.tap(page)
            try await work(browser)
        }
    }

    @Test func storesModelsAsSwiftDataDoes() async throws {
        try await open("Rules") { page in
            try await page.waitFor(
                "inverse=1 unsaved=1 related=1 clash=2 merged=1,5,1 rollback=5,1 where=Fjord cascade=0 deleted=true gone=true"
            )
        }
    }

    @Test func containersOfOneFileShareTheirModels() async throws {
        try await open("Files") { page in try await page.waitFor("same file 1, in memory 0") }
    }

    @Test func queriesFollowTheStore() async throws {
        try await open("Trips") { page in
            try await page.waitFor("No trips")
            try await page.tap("Add Oslo")
            try await page.waitFor("Oslo 0")
            try await page.tap("Rate it")
            try await page.waitFor("Oslo 1")
            try await page.tap("Remove it")
            try await page.waitFor("No trips")
        }
    }

    @Test func objectsMayBringTheirOwnPublisher() async throws {
        try await open("Counter") { page in
            try await page.tap("Click")
            try await page.waitFor("Clicks: 1")
        }
    }

    @Test func delegatesDecideWhatAFieldTakes() async throws {
        try await open("Field") { page in
            try await page.type("12", into: "Number")
            try await page.waitFor("Digits: 12")
            // Two keys before the next frame: the refused one does not come back with the other.
            _ = try await page.evaluate("for (const key of 'a3') document.execCommand('insertText', false, key)")
            try await page.waitFor("Digits: 123")
            try await page.type("a", into: "Number")
            try await page.type("4", into: "Number")
            try await page.waitFor("Digits: 1234")
        }
    }

    @Test func windowsGoOverTheApp() async throws {
        try await open("Window") { page in
            try await page.tap("Open a window")
            try await page.tap("Close the window")
            try await page.tap("Open a window")
            try await page.waitFor("Close the window")
        }
    }

    @Test func pagesCanNavigate() async throws {
        try await open("Pages") { page in
            try await page.tap("Go on")
            try await page.waitFor("Arrived")
        }
    }
}
