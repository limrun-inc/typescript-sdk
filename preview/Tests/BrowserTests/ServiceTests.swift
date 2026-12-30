import Testing

@Suite struct ServiceTests {
    @Test func appsHearNoFromWhatAPageDoesNotHave() async throws {
        try await withApp("Tests/Apps/Services.swift") { page in
            try await page.waitFor("Products 0, health no, calendar no")
            try await page.waitFor("Model no, text 0, speech started")
            try await page.waitFor("Cloud notAuthenticated, workout no, indexed no")
            // The published hash of "abc".
            try await page.waitFor("Hash ba7816bf, turns 3")
            // As iOS writes them.
            let texts = try await page.texts()
            #expect(texts.contains("1.9 mi | 1.9 miles | 3 km | 3 km"))
            #expect(texts.contains("14 oz | 14 ounces | 400 g | 0.4 kg"))
            #expect(texts.contains("1 hour"))

            try await page.tap(label: "Learn more")
            try await page.waitFor("Learned")
            try await page.tap(label: "Close")
            try await page.waitForNo("Swipe to delete")
        }
    }
}
