import Testing

@Suite struct PresentationTests {
    @Test func whatIsInAGeometryReaderCanPresent() async throws {
        try await withApp("Tests/Apps/SheetInReader.swift") { page in
            try await page.tap("Open")
            try await page.waitFor("Ask")
            try await page.tap("Ask")
            try await page.waitFor("Are you sure?")
            try await page.tap("Yes")
            try await page.waitForNo("Are you sure?")
        }
    }
}

@Suite struct PresentingTests {
    @Test func codePresentsAlertsAndOtherControllers() async throws {
        try await withApp("Tests/Apps/Presenting.swift") { page in
            try await page.tap("Ask")
            try await page.waitFor("Of the list")
            try await page.type("Groceries", into: "Name")
            try await page.tap("Save")
            try await page.waitFor("Answer: Groceries")
            try await page.waitForNo("Of the list")

            try await page.tap("Choose")
            try await page.tap("Delete")
            try await page.waitFor("Answer: deleted")

            try await page.tap("Open")
            try await page.waitFor("Level 1")
            try await page.tap("Deeper")
            try await page.waitFor("Level 2")
            try await page.tap("Back")
            try await page.waitForNo("Level 2")
            try await page.waitFor("Level 1")
            try await page.tap("Back")
            try await page.waitForNo("Level 1")
            try await page.waitFor("Answer: opened")

            // Code that runs between two frames can give a field the focus.
            try await page.tap("Write")
            try await page.waitUntil("a field has the focus") {
                try await page.isTrue("document.activeElement?.tagName === 'INPUT'")
            }
        }
    }
}
