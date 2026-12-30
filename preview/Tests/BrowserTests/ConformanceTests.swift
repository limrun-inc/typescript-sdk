import Foundation
import Testing

/// Compares the frames of the conformance app, and what the frameworks answer it, with those recorded on iOS.
@Suite struct ConformanceTests {
    static let folder = ServedApp.home.appendingPathComponent("Conformance")
    static let recording = "iOS-26.4"
    /// Layout may differ by this much in any edge or side, in points.
    static let tolerance = 1.0

    typealias Frames = [String: [Double]]

    static func frames(_ text: String) -> Frames {
        var frames: Frames = [:]
        for match in text.matches(of: /FRAME (\S+) x=(\S+) y=(\S+) w=(\S+) h=(\S+)/) {
            frames[String(match.1)] = [match.2, match.3, match.4, match.5].map { Double($0) ?? .nan }
        }
        return frames
    }

    /// List cases report their place on the screen, so compare them from the first row.
    static func alignLists(_ frames: Frames) -> Frames {
        guard let top = frames["list.a"]?[1] else { return frames }
        var aligned = frames
        for name in frames.keys where name.hasPrefix("list.") { aligned[name]![1] -= top }
        return aligned
    }

    /// What a framework answered. Numbers in an answer may differ by `valueTolerance`, or by 2 in the parts of a color.
    static func values(_ text: String) -> [String: String] {
        let matches = text.matches(of: /VALUE (\S+) = ([^\r\n]*)/)
        return Dictionary(matches.map { (String($0.1), String($0.2)) }, uniquingKeysWith: { $1 })
    }
    static let valueTolerance = 0.05
    static func isSame(_ web: String, _ ios: String) -> Bool {
        let (web, ios) = (web.split(separator: " "), ios.split(separator: " "))
        let isColor = ios.count == 4 && ios.allSatisfy { Int($0) != nil }
        return web.count == ios.count
            && zip(web, ios).allSatisfy { a, b in
                guard let x = Double(a), let y = Double(b) else { return a == b }
                return abs(x - y) <= (isColor ? 2 : valueTolerance) + 0.0001
            }
    }

    @Test func framesAndValuesMatchIOS() async throws {
        let recorded = try String(
            contentsOf: Self.folder.appending(path: "Recordings/\(Self.recording).txt"), encoding: .utf8)
        let expected = Self.alignLists(Self.frames(recorded))
        let known = try String(contentsOf: Self.folder.appending(path: "KnownDifferences.txt"), encoding: .utf8)
        let allowed = Set(known.split(separator: "\n").filter { !$0.hasPrefix("#") }.map { String($0) })

        var log: [String] = []
        try await withApp("Conformance") { page in
            try await page.waitUntil("every case has run", seconds: 40) {
                let error = try await page.error()
                if !error.isEmpty { throw Browser.Problem(description: error) }
                return await page.console.contains { $0.contains("FRAMES DONE") }
            }
            log = await page.console
        }
        let actual = Self.alignLists(Self.frames(log.joined(separator: "\n")))

        var different = Set<String>()
        for (name, frame) in expected {
            let ours = actual[name]
            let matches = ours.map { zip($0, frame).allSatisfy { abs($0 - $1) <= Self.tolerance + 0.001 } } ?? false
            if matches { continue }
            different.insert(name)
            #expect(allowed.contains(name), "\(name): iOS \(frame), web \(ours.map { "\($0)" } ?? "missing")")
        }
        let answers = Self.values(log.joined(separator: "\n"))
        for (name, ios) in Self.values(recorded) {
            let web = answers[name] ?? "missing"
            if Self.isSame(web, ios) { continue }
            different.insert(name)
            #expect(allowed.contains(name), "\(name): iOS \(ios), web \(web)")
        }
        for name in allowed.subtracting(different).sorted() {
            Issue.record("\(name) now matches iOS. Remove it from Conformance/KnownDifferences.txt.")
        }
        print("\(expected.count) frames and \(answers.count) values compared, \(different.count) differ from iOS")
    }
}
