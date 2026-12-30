import Testing

@Suite struct TurnTests {
    @Test func turnsGiveTheNumbersOfApplesSimd() async throws {
        try await withApp("Tests/Apps/Turns.swift") { page in
            try await page.waitFor("Shift")
            let texts = try await page.texts()
            #expect(
                Array(texts.prefix(9)) == [
                    "284 -41 954 -88",
                    "573 740 -351",
                    "1000 2000 3000",
                    "96 192 609 764",
                    "785 1000",
                    "2500 1000",
                    "-2289 -467 250 875",
                    "-949 1000",
                    "1000 2000 3000 0",
                ])

            let before = try await page.place(of: "Shift")
            try await page.tap(label: "Shift")
            try await page.waitUntil("Shift has moved") { try await page.place(of: "Shift").x == before.x + 40 }
        }
    }
}
