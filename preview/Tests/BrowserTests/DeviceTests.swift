import Foundation
import Testing

/// Compares where the parts of each screen of Devices/ are with where iOS puts them, on tablets
/// and on phones on their side. Upright phones follow iOS 26.4, whose recordings are in Examples/ and Conformance/.
/// The one of iOS 27.2 here shows only what is new, because its lists have other margins.
@Suite struct DeviceTests {
    static let folder = ServedApp.home.appendingPathComponent("Devices")

    @Test(arguments: [
        ("iPhone-landscape", "iPhone 17 Pro", true), ("iPhone-Max-landscape", "iPhone 17 Pro Max", true),
        ("iPad-portrait", "iPad Air 11-inch", false), ("iPad-landscape", "iPad Air 11-inch", true),
    ])
    func screensMatchIOS(_ recording: String, _ device: String, isLandscape: Bool) async throws {
        let recorded = try String(
            contentsOf: Self.folder.appending(path: "Recordings/\(recording)/frames.txt"), encoding: .utf8)
        let known = try String(contentsOf: Self.folder.appending(path: "KnownDifferences.txt"), encoding: .utf8)
        let allowed = Set(known.split(separator: "\n").map(String.init).filter { $0.hasPrefix(recording + " ") })

        let app = try String(contentsOf: Self.folder.appending(path: "Devices/DevicesApp.swift"), encoding: .utf8)
        let previews = app.matches(of: try Regex(#"#Preview\("([a-z]+)""#)).compactMap {
            $0[1].substring.map(String.init)
        }

        var log = ""
        try await withApp("Devices") { page in
            for name in [device, isLandscape ? "Landscape" : "Portrait"] {
                _ = try await page.evaluate("import('/loader/device.js').then(d => d.choose('\(name)'))")
            }
            for preview in previews {
                let start = await page.console.count
                try await page.choosePreview(preview)
                // What a screen presents opens after half a second.
                try await page.advance(milliseconds: 700)
                try await page.settle()
                let printed = await page.console.dropFirst(start)
                for line in printed where !line.contains(" more ") {
                    log +=
                        line.replacing("FRAME ", with: "FRAME \(preview).")
                        .replacing("VALUE ", with: "VALUE \(preview).") + "\n"
                }
            }
        }

        let (frames, values) = (ConformanceTests.frames(log), ConformanceTests.values(log))
        var different = Set<String>()
        for (name, ios) in ConformanceTests.frames(recorded) {
            let web = frames[name]
            if let web, zip(web, ios).allSatisfy({ abs($0 - $1) <= ConformanceTests.tolerance + 0.001 }) { continue }
            different.insert("\(recording) \(name)")
            #expect(
                allowed.contains("\(recording) \(name)"),
                "\(recording) \(name): iOS \(ios), web \(web.map { "\($0)" } ?? "missing")")
        }
        for (name, ios) in ConformanceTests.values(recorded) where values[name] != ios {
            different.insert("\(recording) \(name)")
            #expect(
                allowed.contains("\(recording) \(name)"),
                "\(recording) \(name): iOS \(ios), web \(values[name] ?? "missing")")
        }
        for name in allowed.subtracting(different).sorted() {
            Issue.record("\(name) now matches iOS. Remove it from Devices/KnownDifferences.txt.")
        }
    }
}
