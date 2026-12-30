import Testing

@Suite struct ConditionTests {
    @Test func everyBuilderTakesAConditionWithoutAnElse() async throws {
        try await withApp("Tests/Apps/Conditions.swift") { page in
            try await page.waitFor("Show")
            var texts = try await page.texts()
            for text in ["Done", "Pin", "Pears", "4"] { #expect(!texts.contains(text)) }

            try await page.tap(label: "Show")
            try await page.waitFor("Done")
            texts = try await page.texts()
            for text in ["Pin", "Pears", "4"] { #expect(texts.contains(text)) }

            try await page.tap(label: "Show")
            try await page.waitForNo("Done")
        }
    }
}
