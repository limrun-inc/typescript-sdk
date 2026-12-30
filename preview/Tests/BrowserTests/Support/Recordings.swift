import CryptoKit
import Foundation
import Scenarios
import Testing

/// One example app with its scenarios and what they looked like before.
struct Example: Sendable, CustomTestStringConvertible {
    static let folder = ServedApp.home.appendingPathComponent("Examples")

    let name: String
    let scenario: URL

    /// Every scenario, or those named in EXAMPLES, such as "Shop Tasks/add". PART=1/2 leaves out every second one, and
    /// PART=2/2 the others.
    static let all: [Example] = {
        let environment = ProcessInfo.processInfo.environment
        let chosen = environment["EXAMPLES"]?.split(separator: " ").map(String.init) ?? []
        let files = FileManager.default
        let names = (try? files.contentsOfDirectory(atPath: folder.path)) ?? []
        let all = names.sorted().flatMap { name -> [Example] in
            let scenarios = folder.appendingPathComponent("\(name)/Scenarios")
            let found = (try? files.contentsOfDirectory(at: scenarios, includingPropertiesForKeys: nil)) ?? []
            return found.filter { $0.pathExtension == "scenario" }.sorted { $0.path < $1.path }
                .map { Example(name: name, scenario: $0) }
                .filter { chosen.isEmpty || chosen.contains(name) || chosen.contains($0.testDescription) }
        }
        guard let text = environment["PART"], !text.isEmpty else { return all }
        let part = text.split(separator: "/").compactMap { Int($0) }
        precondition(part.count == 2 && part[0] >= 1 && part[0] <= part[1], "PART is \(text), not something like 1/2")
        return all.enumerated().filter { $0.offset % part[1] == part[0] - 1 }.map(\.element)
    }()

    var app: String { "Examples/\(name)/\(name)" }
    var testDescription: String { "\(name)/\(scenario.deletingPathExtension().lastPathComponent)" }
    var recordings: Recordings { Recordings(example: self) }

    /// Changes when the app or this scenario does, and tells whether the iOS recordings are still about them.
    /// Scripts/record-ios.sh computes the same.
    func fingerprint() throws -> String {
        let app = ServedApp.home.appendingPathComponent(self.app)
        let paths = FileManager.default.enumerator(atPath: app.path)?.compactMap { $0 as? String } ?? []
        var hash = SHA256()
        for path in paths.sorted() where !path.contains(".DS_Store") {
            let file = app.appendingPathComponent(path)
            if (try? file.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) == true { continue }
            hash.update(data: try Data(contentsOf: file))
        }
        hash.update(data: try Data(contentsOf: scenario))
        return hash.finalize().map { String(format: "%02x", $0) }.joined()
    }
}

/// How close one snapshot is to iOS.
struct Score: Equatable {
    /// The share of the screen that looks the same, from 0 to 100.
    var pixels: Double
    /// How many of the texts and buttons on iOS are in the same place.
    var placed: Int
    var total: Int

    var text: String { String(format: "pixels %.1f placed %d of %d", pixels, placed, total) }

    init(pixels: Double, placed: Int, total: Int) {
        self.pixels = pixels
        self.placed = placed
        self.total = total
    }

    init?(text: String) {
        guard let match = text.wholeMatch(of: /pixels ([\d.]+) placed (\d+) of (\d+)\n?/) else { return nil }
        self.init(pixels: Double(match.1)!, placed: Int(match.2)!, total: Int(match.3)!)
    }

    /// Smoothing of edges moves the share of pixels a little without anything having changed.
    func isWorse(than old: Score) -> Bool {
        pixels < old.pixels - 0.3 || (total == old.total && placed < old.placed)
    }

    /// The things on iOS that a web screen can be expected to have in the same place.
    static func comparable(_ ios: ScreenLayout) -> [ScreenLayout.Item] {
        ios.items.filter { item in
            // A row is often one item around its texts, which say more about where things are.
            !ios.items.contains {
                $0.kind == "text" && $0 != item && item.name.contains($0.name) && item.surrounds($0)
            }
        }
    }

    /// Things on iOS that are missing or more than 2 pt away on the web.
    static func misplaced(_ web: ScreenLayout, _ ios: ScreenLayout) -> [String] {
        var left = web.items
        return comparable(ios).compactMap { item in
            let same = left.indices.filter { left[$0].kind == item.kind && left[$0].name == item.name }
            guard let nearest = same.min(by: { left[$0].distance(to: item) < left[$1].distance(to: item) }) else {
                return "\(item.kind) “\(item.name)” is missing"
            }
            let found = left.remove(at: nearest)
            return found.distance(to: item) <= 2
                ? nil : "\(item.kind) “\(item.name)” is at \(found.frame), on iOS \(item.frame)"
        }
    }
}

extension ScreenLayout.Item {
    func surrounds(_ other: Self) -> Bool {
        let (a, b) = (frame, other.frame)
        return a[0] <= b[0] + 2 && a[1] <= b[1] + 2 && a[0] + a[2] >= b[0] + b[2] - 2 && a[1] + a[3] >= b[1] + b[3] - 2
    }

    /// How far this is from where iOS has it. iOS often gives a text or button the frame of the row around it,
    /// and then only its height on the screen can be compared.
    func distance(to ios: Self) -> Double {
        if ios.surrounds(self), ios.frame[3] > frame[3] + 4 || ios.frame[2] > frame[2] + 4 {
            return abs(ios.frame[1] + ios.frame[3] / 2 - frame[1] - frame[3] / 2)
        }
        return zip(frame, ios.frame).map { abs($0 - $1) }.max() ?? 0
    }
}

/// How close the timing of an animation is to iOS.
struct MotionScore {
    /// From 0 to 100.
    var likeness: Double
    /// Milliseconds that it takes.
    var length: Int
    var iosLength: Int

    var text: String { String(format: "motion %.1f lasts %d ms, on iOS %d ms", likeness, length, iosLength) }

    init(likeness: Double, length: Int, iosLength: Int) {
        self.likeness = likeness
        self.length = length
        self.iosLength = iosLength
    }

    init?(text: String) {
        guard let match = text.wholeMatch(of: /motion ([\d.]+) lasts (\d+) ms, on iOS (\d+) ms\n?/) else { return nil }
        self.init(likeness: Double(match.1)!, length: Int(match.2)!, iosLength: Int(match.3)!)
    }

    func isWorse(than old: Self) -> Bool { likeness < old.likeness - 0.5 }
}

/// The files next to a scenario. `web` is what we drew when it was last accepted, `ios` what an iPhone drew.
struct Recordings {
    let example: Example

    var folder: URL {
        Example.folder.appendingPathComponent(
            "\(example.name)/Recordings/\(example.scenario.deletingPathExtension().lastPathComponent)")
    }
    /// Where a run leaves what it saw, for people and tools that look into a failure.
    var output: URL {
        ServedApp.home.appendingPathComponent(".build/scenarios/\(example.testDescription)")
    }

    func read(_ file: String) -> Data? { try? Data(contentsOf: folder.appendingPathComponent(file)) }
    func text(_ file: String) -> String? { read(file).map { String(decoding: $0, as: UTF8.self) } }

    func write(_ data: Data, _ file: String, in folder: URL) throws {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try data.write(to: folder.appendingPathComponent(file))
    }
}
