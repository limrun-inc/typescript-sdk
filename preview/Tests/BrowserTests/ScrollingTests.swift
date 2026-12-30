import Foundation
import Testing

/// The numbers are measured on iOS 27.2: see Specs/Platform/UIKitScrolling.md.
@Suite struct ScrollingTests {
    @Test func delegatesHearWhatIOSTellsThem() async throws {
        try await withApp("Tests/Apps/Scrolling.swift") { page in
            // Constraints alone say how large the content is.
            try await page.tap("Show 12")
            try await page.waitFor("850.0 1200.0")
            try await page.tap("To 500")
            try await page.waitFor("move, arrived at 500")
            let row = try await page.place(of: "Row 7")
            // A slow finger lets go without a speed, and content stays.
            try await page.drag(from: row, by: CGSize(width: 0, height: -60)) {
                try await page.advance(milliseconds: 300)
            }
            try await page.waitFor("begin, drag, end, let go false")
            try await page.tap("Stop at 40")
            try await page.drag(from: row, by: CGSize(width: 0, height: 100))
            try await page.waitFor("begin, drag, end, let go true, slide, rest at 40")
        }
    }

    @Test func zoomKeepsTheMiddle() async throws {
        try await withApp("Tests/Apps/Scrolling.swift") { page in
            try await page.tap(label: "Zoom")
            try await page.waitFor(
                """
                two: 2.0, 100 50, 400 200
                least: 1.0, 0 0, 200 100
                place: 4.0, 200 100, 800 400
                wide: 2.0, 200 70, 400 200
                """)
        }
    }

    @Test func stacksShareWhatIsLeft() async throws {
        try await withApp("Tests/Apps/Scrolling.swift") { page in
            try await page.tap(label: "Stacks")
            for line in [
                "fill: 0 0 134 200, 142 0 100 200, 250 0 30 200", "equal: 0 90 88 20, 96 75 88 50, 192 92 88 15",
                "share: 0 180 60 20, 68 150 150 50, 226 185 53 15", "gaps: 0 0 40 20, 95 0 100 50, 250 0 30 15",
                "centers: 0 90 40 20, 92 75 100 50, 250 92 30 15", "down: 0 0 40 119, 0 127 100 50, 0 185 30 15",
            ] { try await page.waitFor(line) }
        }
    }
}
