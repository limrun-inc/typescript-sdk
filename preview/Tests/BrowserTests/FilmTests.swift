import Foundation
import Testing

/// Films and sounds, which the browser plays in its own time.
@Suite struct FilmTests {
    @Test func filmsAndSoundsPlay() async throws {
        try await withApp("Tests/Apps/Films") { page in
            func waitFor(_ text: String) async throws {
                for _ in 0..<100 where try await !page.texts().contains(text) {
                    try await Task.sleep(for: .milliseconds(100))
                    try await page.advance(milliseconds: 16)
                }
                let shown = try await page.texts()
                #expect(shown.contains(text), "\(text) is not in \(shown)")
            }
            try await waitFor("Length: 2.0")
            try await page.tap(label: "Go to the blue part")
            try await waitFor("Time: 1.5")
            try await page.tap(label: "Play")
            try await waitFor("Ended 1 times")
            try await page.tap(label: "Play the sound")
            try await waitFor("Sound: over")
        }
    }
}
