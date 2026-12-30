import Testing
import Videos

@Suite struct EffectTests {
    /// The middle of each part, and a place 5 points from its left edge.
    @Test func effectsDrawWhatTheyShould() async throws {
        try await withApp("Tests/Apps/Effects") { page in
            try await page.settle()
            let picture = try #require(Picture(png: try await page.screenshot(scale: 1 / Browser.scale)))
            func color(_ part: Int, _ x: Int = 30) -> [UInt8] {
                picture.color(x: picture.width / 2 - 30 + x, y: part * 60 + 30)
            }
            let (red, green, blue): ([UInt8], [UInt8], [UInt8]) = ([255, 0, 0], [0, 255, 0], [0, 0, 255])
            let white: [UInt8] = [255, 255, 255]
            #expect(color(0)[2] > 240 && color(0)[0] == 0, "a color effect")
            #expect(color(1, 15) == green, "a distortion takes the color from further right")
            #expect((125...130).contains(color(2)[1]), "a layer effect reads the layer")
            #expect(color(3, 5) == red, "a visual effect knows its size")
            #expect(color(4) == white && color(4, 5) == blue, "the outline of touching corners")
            #expect(color(5) == blue && color(5, 5) != green, "a stack with a priority")
        }
    }

    /// Specs/Materials/Material.md has the levels.
    @Test func materialsHaveTheirLevels() async throws {
        try await withApp("Tests/Apps/Materials.swift") { page in
            try await page.settle()
            let picture = try #require(Picture(png: try await page.screenshot(scale: 1 / Browser.scale)))
            func level(_ row: Int, x: Int) -> Int {
                Int(picture.color(x: x, y: picture.height * (2 * row + 1) / 10)[1])
            }
            for (row, wanted) in [170, 224, 242, 54, 64].enumerated() {
                #expect(abs(level(row, x: 40) - wanted) <= 3, "row \(row): \(level(row, x: 40))")
                // The white beside it does not shine in.
                #expect(abs(level(row, x: picture.width / 2 - 4) - wanted) <= 3, "the edge of row \(row)")
            }
        }
    }
}
