import Foundation
import Testing

/// The same app says the same on iOS 27.2: see Specs/Platform/UIKitControllers.md.
@Suite struct HostingTests {
    @Test func viewsOfSwiftUIStandBetweenThoseOfUIKit() async throws {
        try await withApp("Tests/Apps/Hosting.swift") { page in
            try await page.waitFor("load will layout did layout: 160 42 20 20, top 82")
            let (top, fixed) = (try await page.place(of: "Hello"), try await page.place(of: "Fixed 0"))
            #expect(abs(fixed.y - top.y - 251.4) < 1)
            // Views around follow only if the controller says that they should.
            try await page.tap("Fixed 0")
            try await page.waitFor("load will layout did layout: 160 42 20 20, top 82")
            try await page.tap("Growing 0")
            try await page.waitFor("load will layout did layout: 160 42 20 42, top 82")
        }
    }

    @Test func viewsHearWhichPartOfThemBarsCover() async throws {
        try await withApp("Tests/Apps/ScreenEdges.swift") { page in
            try await page.waitFor(
                """
                whole: 62 0 34 0, 62 16 34 16
                high: 42 0 0 0, 50 8 8 8
                inner: 32 0 0 0, 40 8 8 8
                low: 0 0 0 0, 8 8 8 8
                down: 62 0 34 0, -62
                across: 0 0 0 0, 0
                free: 0 0 0 0, 0
                mark: 16 62
                moved: 0 0 34 0, 32
                """)
        }
    }
}
