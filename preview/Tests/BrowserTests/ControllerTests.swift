import Foundation
import Testing

@Suite struct ControllerTests {
    @Test func viewsOfOtherFrameworksWork() async throws {
        try await withApp("Tests/Apps/Controllers.swift") { page in
            try await page.waitFor("example.org")
            // The segments are as high as they like to be, whatever room there is.
            let segment = try await page.place(ofLabel: "Two")
            let title = try await page.place(of: "Segment 1")
            #expect(title.y > 62 && segment.y - title.y < 40)
            try await page.tap(label: "Three long")
            try await page.waitFor("Segment 2")
            try await page.tap(label: "Sign up with Apple")
            try await page.waitFor("Sign in: canceled")
            try await page.tap(label: "Second")
            try await page.waitFor("Page A")
            try await page.waitFor("Shows 0")
            try await page.drag(from: page.place(of: "Page A"), by: CGSize(width: -250, height: 0))
            try await page.waitFor("Shows 1")
            // On the right half of the dots.
            let dots = try await page.place(of: "Shows 1")
            try await page.tap(CGPoint(x: dots.x + 20, y: dots.y - 30))
            try await page.waitFor("Shows 2")
            // The delegate does not let anybody go there.
            try await page.tap(label: "Closed")
            try await page.waitFor("Shows 2")
        }
    }

    @Test func viewsThatAreOfferedNothingTakeTheirOwnSize() async throws {
        try await withApp("Tests/Apps/OwnSizes.swift") { page in
            // As measured on iOS 27.2.
            for text in ["Label 41 by 20", "Empty 0 by 0", "Scrolled 402 by 20"] {
                try await page.waitFor(text)
            }
        }
    }
}
