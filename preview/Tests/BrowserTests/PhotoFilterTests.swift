import Testing
import Videos

/// The colors are those of Core Image on a Mac for the same picture.
@Suite struct PhotoFilterTests {
    @Test func filtersGiveTheColorsOfCoreImage() async throws {
        try await withApp("Tests/Apps/PhotoFilters.swift") { page in
            try await page.waitFor("Below")
            let picture = try #require(Picture(png: try await page.screenshot(scale: 1 / Browser.scale)))
            func expect(_ x: Int, _ y: Int, _ color: [Int], _ what: Comment) {
                let own = picture.color(x: x, y: y).map(Int.init)
                #expect(zip(own, color).allSatisfy { abs($0 - $1) <= 3 }, "\(what): \(own) is not \(color)")
            }
            expect(5, 5, [79, 79, 79], "the vignette's corner")
            expect(30, 50, [123, 123, 123], "the vignette's middle")
            expect(120, 20, [130, 130, 130], "mono's gray")
            expect(180, 20, [107, 107, 107], "mono's red")
            expect(220, 20, [156, 156, 156], "tonal's gray")
            expect(280, 20, [123, 123, 123], "tonal's red")
            expect(20, 120, [0, 0, 0], "no edge")
            expect(49, 120, [149, 73, 73], "an edge")
            expect(155, 150, [128, 128, 128], "a square of pixellate, which takes the color of its middle")
            expect(165, 150, [204, 51, 51], "the square beside it")
            expect(250, 122, [0, 0, 0], "a filled ring")
            expect(250, 150, [255, 255, 255], "the hole in the ring")
        }
    }
}
