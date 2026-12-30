import Foundation

/// How the moving things on a screen change over time.
public struct Film: Sendable {
    public struct Moment: Sendable {
        /// Milliseconds since the action.
        public var time: Int
        /// Left, top, width and height in points.
        public var frame: [Double]
        public var opacity: Double
        public var color: String

        public init(time: Int, frame: [Double], opacity: Double, color: String) {
            self.time = time
            self.frame = frame
            self.opacity = opacity
            self.color = color
        }
    }

    public private(set) var tracks: [(name: String, moments: [Moment])] = []

    public init() {}

    public mutating func add(name: String, _ moment: Moment) {
        let name = name.replacingOccurrences(of: "\n", with: " ")
        if let index = tracks.firstIndex(where: { $0.name == name }) {
            tracks[index].moments.append(moment)
        } else {
            tracks.append((name, [moment]))
        }
    }

    public init(text: String) {
        var name = ""
        for line in text.split(separator: "\n") {
            if let match = line.wholeMatch(of: /"(.*)"/) { name = String(match.1) }
            guard let match = line.wholeMatch(of: /\ +(\d+) ms: ([-\d. ]+) opacity ([\d.]+) color (.*)/) else {
                continue
            }
            add(
                name: name,
                Moment(
                    time: Int(match.1)!, frame: match.2.split(separator: " ").map { Double($0) ?? 0 },
                    opacity: Double(match.3) ?? 0, color: String(match.4)))
        }
    }

    public var text: String {
        tracks.map { track in
            "\"\(track.name)\"\n"
                + track.moments.map { moment in
                    let frame = moment.frame.map { String(format: "%.1f", $0) }.joined(separator: " ")
                    let opacity = String(format: "%.2f", moment.opacity)
                    return "  \(moment.time) ms: \(frame) opacity \(opacity) color \(moment.color)\n"
                }.joined()
        }.joined()
    }

    /// What changed since an earlier film, in words. Empty when they look the same.
    public func differences(from old: Film) -> [String] {
        var found: [String] = []
        for track in old.tracks where !tracks.contains(where: { $0.name == track.name }) {
            found.append("“\(track.name)” no longer moves")
        }
        for track in tracks {
            guard let before = old.tracks.first(where: { $0.name == track.name }) else {
                found.append("“\(track.name)” moves and did not before")
                continue
            }
            if let last = before.moments.last?.time, let now = track.moments.last?.time, last != now {
                found.append("“\(track.name)” moves for \(now) ms, before \(last) ms")
            }
            let worst = zip(before.moments, track.moments).first { !Self.match($0, $1) }
            if let (old, new) = worst {
                found.append(
                    "“\(track.name)” at \(new.time) ms: \(new.frame) opacity \(new.opacity) \(new.color), "
                        + "before \(old.frame) opacity \(old.opacity) \(old.color)")
            }
        }
        return found
    }

    private static func match(_ a: Moment, _ b: Moment) -> Bool {
        let channels = { (color: String) in color.matches(of: /[\d.]+/).map { Double($0.output) ?? 0 } }
        let (x, y) = (channels(a.color), channels(b.color))
        return zip(a.frame, b.frame).allSatisfy { abs($0 - $1) <= 0.75 } && abs(a.opacity - b.opacity) <= 0.02
            && x.count == y.count && zip(x, y).allSatisfy { abs($0 - $1) <= 3 }
    }
}
