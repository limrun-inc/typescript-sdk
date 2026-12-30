import Foundation
import Testing
import Videos

@Suite struct AnimatorTests {
    /// The numbers are those of iOS 27.2, from `KeyframeTimeline`.
    @Test func keyframesGoWhereTheyDoOnIOS() async throws {
        let expected = [
            "cubic 1.500: 0.000 0.086 0.312 0.633 1.000 1.547 2.250 2.828 3.000 2.461 1.438 0.445 0.000",
            "cubicLinear 1.000: 0.000 0.062 0.250 0.562 1.000 1.500 2.000 2.500 3.000 3.000 3.000 3.000 3.000",
            "linearSpring 1.250: 0.000 0.500 1.000 2.035 2.685 2.911 2.977 2.994 2.999 3.000 3.000 3.000 3.000",
            "cubicSpring 1.250: 0.000 0.312 1.000 2.323 3.026 3.083 3.021 2.997 2.997 2.999 3.000 3.000 3.000",
            "springCubic 1.250: 0.000 0.466 0.821 1.078 1.401 1.760 2.124 2.461 2.740 2.930 3.000 3.000 3.000",
            "spring 1.306: 0.000 0.561 0.984 1.044 1.015 0.999 0.998 1.000 1.000 1.000 1.000 1.000 1.000",
            "move 1.000: 0.000 0.156 0.500 0.844 1.000 5.156 5.500 5.844 6.000 6.000 6.000 6.000 6.000",
        ]
        try await withApp("Tests/Apps/Animators.swift") { page in
            try await page.waitFor("Phase 0")
            let lines = try await page.texts()
            for line in expected {
                let name = line.prefix { $0 != ":" }
                let found = try #require(lines.first { $0.hasPrefix(name + ":") }, "\(name)")
                for (a, b) in zip(found.split(separator: " ").dropFirst(2), line.split(separator: " ").dropFirst(2)) {
                    #expect(try abs(#require(Double(a)) - #require(Double(b))) < 0.0015, "\(found)")
                }
            }
        }
    }

    /// While something moves, the page hears of new texts every 0.25 s, so they can be that much older.
    @Test func animatorsRunWhenTheirTriggerChanges() async throws {
        try await withApp("Tests/Apps/Animators.swift") { page in
            func isShown(_ x: ClosedRange<Double>, _ y: ClosedRange<Double>, phase: Int) async throws -> Bool {
                let texts = try await page.texts()
                let keys = try #require(texts.first { $0.hasPrefix("Keys ") })
                let numbers = keys.split(separator: " ").compactMap { Double($0) }
                return x.contains(numbers[0]) && y.contains(numbers[1]) && texts.contains("Phase \(phase)")
            }
            try await page.advance(milliseconds: 500)
            #expect(try await isShown(0...0, 0...0, phase: 0))
            try await page.tap("Run")
            try await page.advance(milliseconds: 500)
            #expect(try await isShown(23...52, 4.5...10.5, phase: 1))
            try await page.advance(milliseconds: 1000)
            #expect(try await isShown(74...89, 20...20, phase: 2))
            try await page.advance(milliseconds: 1000)
            #expect(try await isShown(50...50, 20...20, phase: 0))
        }
    }

    /// Halfway, a wide bar that turns by 90 degrees also reaches above and below its place.
    @Test func anAppsOwnTransitionTurnsAView() async throws {
        try await withApp("Tests/Apps/Animators.swift") { page in
            try await page.tap("Show")
            try await page.advance(milliseconds: 500)
            let halfway = try #require(try await Picture(png: page.screenshot(scale: 1 / Browser.scale)))
            try await page.advance(milliseconds: 1500)
            let end = try #require(try await Picture(png: page.screenshot(scale: 1 / Browser.scale)))
            func redRows(_ picture: Picture) -> Int {
                (0..<picture.height).filter { y in
                    (0..<picture.width).contains { x in
                        let color = picture.color(x: x, y: y)
                        return Int(color[0]) - Int(color[1]) > 40
                    }
                }.count
            }
            #expect(abs(redRows(end) - 20) <= 1)
            #expect(redRows(halfway) > 50)
        }
    }
}
