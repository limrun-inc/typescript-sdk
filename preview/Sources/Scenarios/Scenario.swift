import Foundation

/// What a person does and sees in an app, read from a `.scenario` file. The same file runs on iOS and on the web.
///
/// Docs/Scenarios.md describes the format.
public struct Scenario: Sendable {
    public enum Direction: String, Sendable { case left, right, up, down }

    public indirect enum Step: Equatable, Sendable {
        case tap(String)
        case type(String, field: String)
        /// Finishes typing, as the return key does.
        case submit
        /// Presses in the middle of something, moves by some points, waits a moment and lets go.
        case drag(String, x: Double, y: Double)
        /// Flicks something in a direction, as when turning a page.
        case swipe(String, Direction)
        /// Moves a slider to a share of its length.
        case slide(String, to: Double)
        /// Moves the content up by some points, or down if negative.
        case scroll(Double)
        case see(String)
        case notSee(String)
        case wait(seconds: Double)
        case appearance(dark: Bool)
        case relaunch
        /// Compares the screen with its recordings.
        case snapshot(String)
        /// Does something and follows everything that moves.
        case film(String, Step)

        /// Videos of iOS come from its slow motion, which slows down animations but not fingers. So iOS only
        /// films actions that take no time themselves.
        public var isSlowedOnIOS: Bool {
            switch self {
            case .tap, .submit: true
            default: false
            }
        }
    }

    public struct Line: Sendable {
        public let number: Int
        public let step: Step
    }

    public struct Mistake: Error, CustomStringConvertible { public let description: String }

    public let name: String
    public let lines: [Line]

    public init(file: URL) throws {
        try self.init(
            name: file.deletingPathExtension().lastPathComponent, text: String(contentsOf: file, encoding: .utf8))
    }

    public init(name: String, text: String) throws {
        self.name = name
        var lines: [Line] = []
        for (index, line) in text.components(separatedBy: "\n").enumerated() {
            let line = line.trimmingCharacters(in: .whitespaces)
            if line.isEmpty || line.hasPrefix("#") { continue }
            guard let step = Self.step(line) else {
                throw Mistake(description: "\(name).scenario:\(index + 1): cannot understand “\(line)”")
            }
            lines.append(Line(number: index + 1, step: step))
        }
        self.lines = lines

        var used = Set<String>()
        for line in lines {
            let name: String
            switch line.step {
            case .snapshot(let snapshot): name = "snapshot " + snapshot
            case .film(let film, _): name = "film " + film
            default: continue
            }
            if !used.insert(name).inserted {
                throw Mistake(description: "\(self.name).scenario:\(line.number): “\(name)” is used twice")
            }
        }
    }

    /// Whether iOS has something to say about this. If not, it runs on the web alone.
    public var needsIOS: Bool {
        lines.contains {
            switch $0.step {
            case .snapshot: true
            case .film(_, let action): action.isSlowedOnIOS
            default: false
            }
        }
    }

    private static func step(_ line: String) -> Step? {
        if let match = line.wholeMatch(of: /film ([a-z0-9-]+): (.+)/) {
            guard let action = step(String(match.2)) else { return nil }
            switch action {
            case .tap, .drag, .swipe, .appearance, .submit, .slide: return .film(String(match.1), action)
            default: return nil
            }
        }
        if let match = line.wholeMatch(of: /snapshot ([a-z0-9-]+)/) { return .snapshot(String(match.1)) }
        if let match = line.wholeMatch(of: /tap "(.+)"/) { return .tap(String(match.1)) }
        if let match = line.wholeMatch(of: /type "(.+)" into "(.+)"/) {
            return .type(String(match.1), field: String(match.2))
        }
        if line == "submit" { return .submit }
        if let match = line.wholeMatch(of: /drag "(.+)" by (-?\d+) (-?\d+)/) {
            return .drag(String(match.1), x: Double(match.2)!, y: Double(match.3)!)
        }
        if let match = line.wholeMatch(of: /swipe "(.+)" (left|right|up|down)/) {
            return .swipe(String(match.1), Direction(rawValue: String(match.2))!)
        }
        if let match = line.wholeMatch(of: /slide "(.+)" to ([01](?:\.\d+)?)/) {
            return .slide(String(match.1), to: Double(match.2)!)
        }
        if let match = line.wholeMatch(of: /scroll (-?\d+)/) { return .scroll(Double(match.1)!) }
        if let match = line.wholeMatch(of: /see "(.+)"/) { return .see(String(match.1)) }
        if let match = line.wholeMatch(of: /not see "(.+)"/) { return .notSee(String(match.1)) }
        if let match = line.wholeMatch(of: /wait (\d+(?:\.\d+)?)s/) { return .wait(seconds: Double(match.1)!) }
        if let match = line.wholeMatch(of: /appearance (dark|light)/) { return .appearance(dark: match.1 == "dark") }
        if line == "relaunch" { return .relaunch }
        return nil
    }
}
