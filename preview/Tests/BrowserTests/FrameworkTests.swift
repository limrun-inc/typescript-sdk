import Testing

@Suite struct FrameworkTests {
    @Test func combineWaitsAsSchedulersSay() async throws {
        try await withApp("Tests/Apps/Schedulers.swift") { page in
            for line in [
                "now", "value", "end", "debounce 5", "throttle [1, 5]", "throttle first [1, 2]",
                "ticked 3, scheduled 5", "picky [1, 2, 3]", "countdown [5, 3, 1]", "clock [1, 2]", "201 from a sample",
            ] { try await page.waitFor(line) }
            let lines = try await page.texts()
            #expect(lines.first == "now")
            #expect(try #require(lines.firstIndex(of: "value")) < #require(lines.firstIndex(of: "end")))
            #expect(!lines.contains("ticked 4, scheduled 5"))
        }
    }

    @Test func theKeychainFindsItemsByWhatTheyHave() async throws {
        try await withApp("Tests/Apps/Keychain.swift") { page in
            for line in [
                "add ada 0", "add bob 0", "again true", "labels [\"L\", \"M\"]", "data secret", "gone true",
                "timed out",
            ] { try await page.waitFor(line) }
        }
    }

    /// A page has no camera to scan with and knows no places. Apps hear so and show what they show on such a device.
    @Test func appsHearThatThereIsNoCamera() async throws {
        try await withApp("Tests/Apps/Camera.swift") { page in
            for answer in ["Camera false false", "Scanner false", "Search failed true"] {
                try await page.waitFor(answer)
            }
            #expect(await page.console.contains { $0.contains("MKLocalSearch") })
        }
    }
}
