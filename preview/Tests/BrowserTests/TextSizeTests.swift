import Testing

/// The sizes are those of iOS 27.2 for the same views.
@Suite struct TextSizeTests {
    private static let ios = [
        "xSmall": """
        scaled 8.67 30.67 5.67
        body 33.00 17.00
        two lines 33.00 36.00
        size 20 45.00 24.00
        Georgia 41.00 19.33
        Georgia fixed 48.33 23.00
        limited 35.00 18.00
        bordered 42.67 31.00
        field 300.00 34.00
        toggle 300.00 28.00
        """,
        "large": """
        scaled 10.00 33.00 7.00
        body 39.00 20.33
        two lines 39.00 42.33
        size 20 45.00 24.00
        Georgia 48.33 23.00
        Georgia fixed 48.33 23.00
        limited 39.00 20.33
        bordered 46.00 34.33
        field 300.00 34.00
        toggle 300.00 28.00
        """,
        "xxxLarge": """
        scaled 13.33 38.67 10.00
        body 51.00 27.67
        two lines 51.00 56.67
        size 20 45.00 24.00
        Georgia 62.67 29.67
        Georgia fixed 48.33 23.00
        limited 43.33 23.00
        bordered 53.33 41.67
        field 300.00 36.00
        toggle 300.00 28.00
        """,
        "accessibility3": """
        scaled 21.67 49.00 17.00
        body 88.00 48.00
        two lines 88.00 96.00
        size 20 45.00 24.00
        Georgia 106.33 50.00
        Georgia fixed 48.33 23.00
        limited 43.33 23.00
        bordered 86.33 62.00
        field 300.00 56.00
        toggle 300.00 48.00
        """,
        "accessibility5": """
        scaled 28.33 56.33 22.33
        body 115.67 63.33
        two lines 115.67 125.33
        size 20 45.00 24.00
        Georgia 135.00 63.67
        Georgia fixed 48.33 23.00
        limited 43.33 23.00
        bordered 110.33 77.33
        field 300.00 72.00
        toggle 300.00 63.33
        """,
    ]

    @Test func viewsGrowWithTheTextSizeAsOnIOS() async throws {
        try await withApp("Tests/Apps/TextSizes.swift") { page in
            for (size, ios) in Self.ios.sorted(by: { $0.key < $1.key }) {
                _ = try await page.evaluate("import('/loader/device.js').then(d => d.choose('\(size)'))")
                try await page.settle()
                let web = try await page.texts()
                for line in ios.split(separator: "\n") {
                    let (name, wanted) = Self.numbers(String(line))
                    let found = web.map(Self.numbers).first { $0.0 == name }?.1 ?? []
                    // iOS rounds to pixels, which are a third of a point.
                    #expect(
                        found.count == wanted.count && zip(found, wanted).allSatisfy { abs($0 - $1) < 0.35 },
                        "\(size) \(name): iOS \(wanted), web \(found)")
                }
            }
        }
    }

    /// The name at the start of a line, and the last numbers of it.
    private static func numbers(_ line: String) -> (String, [Double]) {
        let words = line.split(separator: " ")
        let count = line.hasPrefix("scaled") ? 3 : 2
        return (words.dropLast(count).joined(separator: " "), words.suffix(count).compactMap { Double($0) })
    }
}
