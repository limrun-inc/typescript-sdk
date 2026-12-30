import CoreGraphics
import Testing

@Suite struct RowTests {
    @Test func rowsOpenGoAndAreChosen() async throws {
        try await withApp("Tests/Apps/Rows.swift") { page in
            try await page.waitFor("Work")
            #expect(try await !page.texts().contains("Plans"))
            try await page.tap(label: "Work")
            try await page.waitFor("Plans")

            // Deleting changes the array behind the list, which the list below shows too.
            let row = try await page.place(of: "Ivy")
            try await page.drag(from: CGPoint(x: row.x + 100, y: row.y), by: CGSize(width: -110, height: 0))
            try await page.tap(label: "Delete")
            try await page.waitForNo("Ivy!")

            try await page.tap(label: "Moss!")
            try await page.tap(label: "Fern!")
            try await page.waitFor("Chosen: Fern Moss, days: 0")

            try await page.tap(label: "5")
            try await page.tap(label: "9")
            try await page.waitFor("Chosen: Fern Moss, days: 2")
            try await page.tap(label: "5")
            try await page.waitFor("Chosen: Fern Moss, days: 1")

            #expect(try await page.texts().contains("Some bold and thin words here"))
        }
    }
}
