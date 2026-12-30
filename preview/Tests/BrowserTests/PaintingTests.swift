import Foundation
import Testing
import Videos

/// The colors are those of iOS 27.2: see Specs/Drawing/Canvas.md.
@Suite struct PaintingTests {
    @Test func drawsWhatIOSDraws() async throws {
        try await withApp("Tests/Apps/Painting.swift") { page in
            let picture = try #require(try await Picture(png: page.screenshot(scale: 1 / Browser.scale)))
            for (column, row, x, y, name, color) in points {
                let seen = picture.color(x: 1 + column * 100 + x, y: 201 + row * 100 + y).prefix(3).map { Int($0) }
                let isClose = zip(seen, color).allSatisfy { abs($0 - $1) <= 6 }
                #expect(isClose, "\(name): \(seen) instead of \(color)")
            }
        }
    }

    /// The edges are those that `ImageRenderer` drew on a Mac.
    @Test func matricesMoveWhatIsDrawn() async throws {
        try await withApp("Tests/Apps/Projections.swift") { page in
            let picture = try #require(try await Picture(png: page.screenshot(scale: 1 / Browser.scale)))
            let edges = [(0, 10, 25), (1, 10, 15), (2, 20, 60), (3, 20, 60)]
            for (row, left, right) in edges {
                func isBlack(_ x: Int) -> Bool { picture.color(x: 121 + x, y: 246 + row * 100 + 5)[0] < 128 }
                #expect((0..<100).filter(isBlack) == Array(left..<right), "bar \(row)")
            }
        }
    }

    /// A square of the canvas, a place in it, what is there and its color.
    private let points: [(Int, Int, Int, Int, String, [Int])] = [
        (0, 1, 30, 20, "symbol", [0, 195, 208]),
        (0, 1, 70, 20, "faded symbol", [114, 211, 218]),
        (0, 1, 25, 75, "stretched symbol", [114, 211, 218]),
        (1, 1, 30, 30, "layer red", [242, 142, 144]),
        (1, 1, 50, 50, "layer overlap", [114, 182, 242]),
        (2, 1, 50, 50, "shapes overlap", [121, 139, 199]),
        (3, 1, 50, 50, "multiply", [0, 154, 0]),
        (3, 1, 70, 70, "cyan", [0, 192, 232]),
        (0, 2, 40, 40, "clip in", [52, 199, 89]),
        (0, 2, 65, 40, "clip twice", [203, 48, 224]),
        (0, 2, 65, 60, "clip twice out", [229, 229, 229]),
        (0, 2, 22, 22, "clip out", [229, 229, 229]),
        (1, 2, 15, 15, "inverse in", [52, 199, 89]),
        (1, 2, 50, 50, "inverse out", [229, 229, 229]),
        (2, 2, 60, 65, "mask B", [94, 106, 184]),
        (2, 2, 50, 20, "mask out", [229, 229, 229]),
        (3, 2, 40, 40, "blur mid", [255, 56, 60]),
        (3, 2, 20, 40, "blur edge", [243, 134, 137]),
        (0, 3, 30, 30, "shadow red", [255, 56, 60]),
        (0, 3, 50, 50, "shadow yellow", [255, 204, 0]),
        (1, 3, 30, 50, "threshold", [97, 85, 245]),
        (1, 3, 52, 50, "threshold bridge", [97, 85, 245]),
        (1, 3, 52, 35, "threshold out", [229, 229, 229]),
        (2, 3, 20, 40, "blur scaled", [242, 140, 141]),
        (2, 3, 14, 40, "blur scaled out", [236, 182, 183]),
        (3, 3, 30, 30, "filters white", [200, 200, 200]),
        (3, 3, 70, 70, "filters red", [86, 86, 86]),
        (0, 4, 50, 85, "conic bottom", [254, 56, 60]),
        (0, 4, 50, 15, "conic top", [54, 198, 90]),
        (1, 4, 20, 50, "cg", [0, 0, 0]),
        (1, 4, 55, 30, "one glow", [102, 11, 6]),
        (1, 4, 65, 30, "two glows", [204, 22, 12]),
        (2, 4, 30, 30, "out kept", [255, 56, 60]),
        (2, 4, 50, 50, "out gone", [229, 229, 229]),
        (3, 0, 65, 65, "star", [255, 141, 40]),
    ]
}
