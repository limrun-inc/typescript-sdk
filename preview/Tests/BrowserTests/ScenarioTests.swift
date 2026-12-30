import Foundation
import Scenarios
import Testing
import Videos

/// Plays every scenario of every example, and compares what it sees with the recordings next to it.
///
/// Files are found by looking, so adding an example needs no change here. See Docs/Scenarios.md.
@Suite struct ScenarioTests {
    /// Scripts/accept.sh sets this to replace the web recordings with what the run sees.
    static let accepts = ProcessInfo.processInfo.environment["ACCEPT"] != nil
    static let acceptsWorse = ProcessInfo.processInfo.environment["ACCEPT"] == "worse"

    @Test(arguments: Example.all) func plays(_ example: Example) async throws {
        let served = try await ServedApp(example.app)
        try await Turns.forBrowsers.run {
            // The graphics chip of a virtual machine hangs now and then, and pictures from then on say nothing about the
            // app. GraphicsTests has what the page does about it.
            while try await !play(example, served) { problems.all = [] }
            for problem in problems.all { Issue.record("\(problem)") }
        }
    }

    private final class Problems: @unchecked Sendable { var all: [String] = [] }
    /// What is wrong with this scenario, if the graphics device lasts to its end.
    private let problems = Problems()

    /// Returns false if the graphics device was lost on the way and all has to be played again.
    private func play(_ example: Example, _ served: ServedApp) async throws -> Bool {
        let scenario = try Scenario(file: example.scenario)
        let recordings = example.recordings
        try? FileManager.default.removeItem(at: recordings.output)
        let page = try await Browser(url: served.url, isForFilms: true)
        do {
            for line in scenario.lines {
                do {
                    try await perform(line.step, page, served.url, recordings)
                } catch {
                    try? recordings.write(await page.screenshot(), "failed.png", in: recordings.output)
                    throw Browser.Problem(
                        description: "\(example.testDescription).scenario:\(line.number): \(error)\n"
                            + "Screen: \(recordings.output.path)/failed.png")
                }
                let crash = try await page.error()
                if !crash.isEmpty {
                    throw Browser.Problem(description: "\(example.testDescription).scenario:\(line.number): \(crash)")
                }
            }
        } catch {
            let isLost = await page.hasLostDevice
            await page.close()
            if isLost { return false }
            throw error
        }
        let isLost = await page.hasLostDevice
        await page.close()
        if isLost { return false }
        try checkSource(example)
        return true
    }

    private func perform(_ step: Scenario.Step, _ page: Browser, _ url: URL, _ recordings: Recordings) async throws {
        switch step {
        case .film(let name, let action):
            let (film, frames) = try await page.film { try await act(action, page, url) }
            try await check(film, frames, name, recordings, onIOS: action.isSlowedOnIOS)
        case .snapshot(let name):
            try await page.settle()
            try check(try await page.layout(), try await page.screenshot(), name, recordings)
        default:
            try await act(step, page, url)
            if case .wait = step { return }
            try await page.settle()
        }
    }

    private func act(_ step: Scenario.Step, _ page: Browser, _ url: URL) async throws {
        switch step {
        case .tap(let name): try await page.tap(page.place(named: name))
        case .type(let text, let field): try await page.type(text, into: field)
        case .submit: try await page.pressReturn()
        case .drag(let name, let x, let y):
            try await page.drag(from: page.place(named: name), by: CGSize(width: x, height: y)) {
                // Speed counts for 0.15 s after the last movement.
                try await page.advance(milliseconds: 200)
            }
        case .swipe(let name, let direction):
            let offsets: [Scenario.Direction: CGSize] = [
                .left: CGSize(width: -160, height: 0), .right: CGSize(width: 160, height: 0),
                .up: CGSize(width: 0, height: -160), .down: CGSize(width: 0, height: 160),
            ]
            try await page.drag(from: page.place(named: name), by: offsets[direction]!)
        case .slide(let name, let share): try await page.slide(name, to: share)
        case .scroll(let distance): try await page.scroll(distance)
        case .see(let name): try await page.waitToSee(name)
        case .notSee(let name): try await page.waitNotToSee(name)
        case .wait(let seconds): try await page.advance(milliseconds: seconds * 1000)
        case .appearance(let dark): try await page.setAppearance(dark: dark)
        case .relaunch: try await page.open(url)
        case .snapshot, .film: break
        }
    }

    // MARK: Comparing

    private func fail(_ recordings: Recordings, _ name: String, _ problem: String) {
        problems.all.append(
            "\(recordings.example.testDescription) “\(name)”: \(problem)\nSee \(recordings.output.path)")
    }

    private func check(_ layout: ScreenLayout, _ png: Data, _ name: String, _ recordings: Recordings) throws {
        try recordings.write(png, name + ".web.png", in: recordings.output)
        try recordings.write(Data(layout.text.utf8), name + ".web.layout", in: recordings.output)
        let isCloser = try checkAgainstIOS(layout, png, name, recordings)
        if Self.accepts {
            guard isCloser else { return }
            if Set(try changes(layout, png, name, recordings)).isEmpty { return }
            try recordings.write(png, name + ".web.png", in: recordings.folder)
            try recordings.write(Data(layout.text.utf8), name + ".web.layout", in: recordings.folder)
            return
        }
        for change in try changes(layout, png, name, recordings) { fail(recordings, name, change) }
    }

    /// What differs from the last accepted recording.
    private func changes(
        _ layout: ScreenLayout, _ png: Data, _ name: String, _ recordings: Recordings
    ) throws -> [String] {
        guard let oldPNG = recordings.read(name + ".web.png").flatMap(Picture.init(png:)),
            let oldLayout = recordings.text(name + ".web.layout"), let picture = Picture(png: png)
        else { return ["has no web recording. Run Scripts/accept.sh \(recordings.example.name)"] }
        var changes: [String] = []
        let old = ScreenLayout(text: oldLayout).items
        let isSame = { (a: ScreenLayout.Item, b: ScreenLayout.Item) in
            a.kind == b.kind && a.name == b.name && zip(a.frame, b.frame).allSatisfy { abs($0 - $1) <= 0.5 }
        }
        for item in old where !layout.items.contains(where: { isSame($0, item) }) {
            let now = layout.items.first { $0.kind == item.kind && $0.name == item.name }
            changes.append(
                "\(item.kind) “\(item.name)” was at \(item.frame), now \(now.map { "\($0.frame)" } ?? "gone")")
        }
        for item in layout.items where !old.contains(where: { $0.kind == item.kind && $0.name == item.name }) {
            changes.append("\(item.kind) “\(item.name)” is new")
        }
        let squares = picture.changedSquares(from: oldPNG, scale: Int(Browser.scale))
        if !squares.isEmpty {
            let area = squares.reduce(squares[0]) { $0.union($1) }
            changes.append("the picture changed in \(squares.count) squares within \(area)")
            let marked = picture.marking(squares, scale: Int(Browser.scale))
            try recordings.write(marked.png, name + ".changed.png", in: recordings.output)
        }
        return changes
    }

    /// Whether this is at least as close to iOS as the score on file. Accepting saves the new score.
    private func checkAgainstIOS(
        _ layout: ScreenLayout, _ png: Data, _ name: String, _ recordings: Recordings
    ) throws -> Bool {
        guard let iosPNG = recordings.read(name + ".ios.png").flatMap(Picture.init(png:)),
            let iosLayout = recordings.text(name + ".ios.layout"), let picture = Picture(png: png)
        else {
            fail(recordings, name, "has no iOS recording. Run Scripts/record-ios.sh \(recordings.example.name)")
            return false
        }
        let ios = ScreenLayout(text: iosLayout)
        let misplaced = Score.misplaced(layout, ios)
        let total = Score.comparable(ios).count
        let score = Score(
            pixels: picture.likeness(to: iosPNG), placed: total - misplaced.count, total: total)
        try recordings.write(
            Data(misplaced.map { $0 + "\n" }.joined().utf8), name + ".misplaced.txt", in: recordings.output)
        let old = recordings.text(name + ".score").flatMap(Score.init(text:))
        if let old, score.isWorse(than: old), !Self.acceptsWorse {
            fail(
                recordings, name,
                "is further from iOS than before: \(score.text), was \(old.text)\n" + misplaced.joined(separator: "\n"))
            return false
        }
        if Self.accepts { try recordings.write(Data((score.text + "\n").utf8), name + ".score", in: recordings.folder) }
        return true
    }

    private func check(
        _ film: Film, _ frames: [Picture], _ name: String, _ recordings: Recordings, onIOS: Bool
    ) async throws {
        let video = recordings.output.appendingPathComponent(name + ".web.mp4")
        try recordings.write(Data(film.text.utf8), name + ".web.film", in: recordings.output)
        try await Turns.forFilms.run { try await Video.write(frames, to: video) }
        if film.tracks.isEmpty { fail(recordings, name, "nothing moves") }
        if onIOS, try await !checkMotionAgainstIOS(frames, name, recordings) { return }

        var changes: [String] = []
        let old = recordings.folder.appendingPathComponent(name + ".web.mp4")
        if let oldFilm = recordings.text(name + ".web.film"), FileManager.default.fileExists(atPath: old.path) {
            changes = film.differences(from: Film(text: oldFilm))
            // Chrome draws moving text slightly differently from run to run, and so does the encoder: by up to 14 when
            // measured. The film above has the exact positions and colors, so this looks for what it cannot tell.
            let (before, now) = (try await Video.read(old), try await Video.read(video))
            if before.count != now.count {
                changes.append("the video has \(now.count) frames, before \(before.count)")
            }
            let different = zip(before, now).enumerated().compactMap { index, frames in
                let squares = frames.1.changedSquares(from: frames.0, scale: 1, tolerance: 20)
                return squares.isEmpty ? nil : (index, squares)
            }
            if let (index, squares) = different.first {
                let area = squares.reduce(squares[0]) { $0.union($1) }
                changes.append(
                    "\(different.count) of \(now.count) frames changed, first at \(index * 1000 / Video.framesPerSecond) ms "
                        + "within \(area)")
                try recordings.write(
                    now[index].marking(squares, scale: 1).png, name + ".changed-frame.png", in: recordings.output)
            }
        } else {
            changes = ["has no web recording. Run Scripts/accept.sh \(recordings.example.name)"]
        }
        if changes.isEmpty { return }
        if Self.accepts {
            try recordings.write(Data(film.text.utf8), name + ".web.film", in: recordings.folder)
            try recordings.write(try Data(contentsOf: video), name + ".web.mp4", in: recordings.folder)
        } else {
            for change in changes { fail(recordings, name, change) }
        }
    }

    /// Whether the timing is at least as close to iOS as the score on file. Accepting saves the new score.
    private func checkMotionAgainstIOS(
        _ frames: [Picture], _ name: String, _ recordings: Recordings
    ) async throws -> Bool {
        let video = recordings.folder.appendingPathComponent(name + ".ios.mp4")
        guard FileManager.default.fileExists(atPath: video.path) else {
            fail(recordings, name, "has no iOS video. Run Scripts/record-ios.sh \(recordings.example.name)")
            return false
        }
        let (web, ios) = (Course(frames), Course(try await Video.read(video)))
        let score = MotionScore(likeness: web.likeness(to: ios), length: web.length, iosLength: ios.length)
        if let old = recordings.text(name + ".motion").flatMap(MotionScore.init(text:)), score.isWorse(than: old),
            !Self.acceptsWorse
        {
            fail(recordings, name, "moves less like iOS than before: \(score.text), was \(old.text)")
            return false
        }
        if Self.accepts {
            try recordings.write(Data((score.text + "\n").utf8), name + ".motion", in: recordings.folder)
        }
        return true
    }

    /// iOS recordings must be about the app and scenario as they are now.
    private func checkSource(_ example: Example) throws {
        let recorded = example.recordings.text("ios-source.txt")?.trimmingCharacters(in: .whitespacesAndNewlines)
        if recorded == nil, try !Scenario(file: example.scenario).needsIOS { return }
        if recorded != (try example.fingerprint()) {
            Issue.record(
                "\(example.testDescription) changed since iOS was recorded. Run Scripts/record-ios.sh \(example.name)")
        }
    }
}
