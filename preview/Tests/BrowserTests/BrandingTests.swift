import Foundation
import Testing
import Videos

@Suite struct BrandingTests {
    /// What iOS 27.2 says for the same app.
    @Test func appsKeepTheirOwnLook() async throws {
        try await withApp("Tests/Apps/Branding") { page in
            try await page.waitFor("bold 72, family 40, file 24, full 72, medium 72, semibold 72, thin 24")
            try await page.waitFor("large 40, small 22, typed 40, vertical 22")
            try await page.waitFor("all 0 0, keyboard 62 34, plain 62 34, top 0 34")
            try await page.waitFor("row 44, late 20, bar 0, fine false, hovers false")

            // Of three prompts, one is red, one stays gray in a blue field, and one is green and larger.
            let picture = try #require(Picture(png: try await page.screenshot(scale: 1)))
            func rows(_ isIt: ([UInt8]) -> Bool) -> Int {
                (0..<picture.height).count { y in (16..<60).contains { isIt(picture.color(x: $0, y: y)) } }
            }
            let red = rows { $0[0] > 200 && $0[1] < 100 && $0[2] < 110 }
            let green = rows { $0[1] > 170 && $0[0] < 100 && $0[2] < 130 }
            #expect(red > 10 && Double(green) > 1.5 * Double(red), "\(red) \(green)")
            #expect(rows { $0[2] > 200 && $0[0] < 60 && $0[1] < 160 } == 0)
        }
    }
}
