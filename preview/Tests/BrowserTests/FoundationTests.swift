import Testing

@Suite struct FoundationTests {
    /// The lines are what Tests/Apps/Foundations.swift says with Apple's Foundation on macOS.
    @Test func answersAsApplesFoundation() async throws {
        try await withApp("Tests/Apps/Foundations.swift") { page in
            for line in [
                "integer [3, 2, 1, 12, 0, 0]",
                "double [3.0, 2.5, 1.0, 12.0, 0.0, 0.0]",
                "bool [true, true, true, false, false, false]",
                "string [\"3\", \"2.5\", \"1\", \"12\", \"nil\", \"nil\"]",
                "list [\"a\", \"b\"] [\"k\": 1]",
                "data 2 https://a.b/c",
                "date 5.0",
                "casts 3.0 1",
                "texts [true, true, true, false, false, false]",
                "suite 7 9 9",
                "2023-11-15T01:13:20+03:00 2023-11-15T01:13:20.250+03:00 2023-W46-03 2023319",
                "1700000000 1677715200 nil nil",
                "told 1",
                "good|<gpx|<p3|>p|<name|Ötzi |&| Co|>name|x<y|>gpx",
                "bad|<a|\n|<b|error 76 line 2",
            ] { try await page.waitFor(line) }
        }
    }

    @Test func defaultsReachViewsAndSurviveAReload() async throws {
        try await withApp("Tests/Apps/Foundations.swift") { page in
            try await page.waitFor("Starts 0, shown 0")
            try await page.tap("Count")
            try await page.waitFor("Starts 0, shown 1")
            _ = try await page.evaluate("location.reload()")
            try await page.waitFor("Starts 1, shown 1")
        }
    }
}
