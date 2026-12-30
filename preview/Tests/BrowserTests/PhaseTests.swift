import Testing

@Suite struct PhaseTests {
    /// See Specs/Platform/ScenePhases.md. Where the notifications come between the phases differs a little from iOS.
    @Test func anAppStartsInTheBackground() async throws {
        try await withApp("Tests/Apps/Phases.swift") { page in
            try await page.waitFor("7 became active")
            let lines = try await page.texts().map { $0.split(separator: " ").dropFirst().joined(separator: " ") }
            #expect(lines.first == "launched")
            #expect(
                lines.filter { $0.hasPrefix("scene") } == [
                    "scene background background", "scene background inactive", "scene inactive active",
                ])
            #expect(lines.filter { $0.hasPrefix("view") } == ["view inactive", "view inactive active"])
            #expect(lines.contains("entering"))
            try await page.waitFor("Started with 5")
        }
    }
}
