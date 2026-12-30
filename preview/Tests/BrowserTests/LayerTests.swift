import Testing
import Videos

@Suite struct LayerTests {
    @Test func layersShowInsideTheirViews() async throws {
        try await withApp("Tests/Apps/Layers.swift") { page in
            try await page.waitFor("Below")
            let picture = try #require(Picture(png: try await page.screenshot(scale: 1 / Browser.scale)))
            func color(_ x: Int, _ y: Int) -> [UInt8] { picture.color(x: x, y: y) }
            let (white, green): ([UInt8], [UInt8]) = ([255, 255, 255], [0, 255, 0])

            #expect(color(2, 5)[0] > 240 && color(198, 5)[2] > 240, "a gradient from red to blue")
            #expect(color(100, 100) == [255, 255, 0], "a layer with a color, on top")
            #expect(color(100, 160) == green, "half a ring that a path makes")
            #expect(color(160, 95) != green, "its end is cut off straight")
            #expect(color(100, 250)[0] == 255 && color(53, 203) == white, "a round mask")
            #expect(color(100, 350) == [128, 0, 128], "a view with a camera's layer")
            #expect(color(100, 450) == [0, 0, 0], "a camera's layer in another one")
            #expect(color(100, 550) == [255, 0, 255] && color(60, 510) == white, "particles that stay in the middle")
        }
    }
}
