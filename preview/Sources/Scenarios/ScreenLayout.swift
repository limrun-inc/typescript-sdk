import Foundation

/// The named things on a screen and where they are, one per line, so a change reads as text.
public struct ScreenLayout: Sendable {
    public struct Item: Equatable, Sendable {
        /// `text` or `button`.
        public var kind: String
        public var name: String
        /// Left, top, width and height in points.
        public var frame: [Double]

        public init(kind: String, name: String, frame: [Double]) {
            self.kind = kind
            self.name = name.replacingOccurrences(of: "\n", with: " ")
            self.frame = frame.map { ($0 * 10).rounded() / 10 + 0 }
        }
    }

    public var items: [Item]

    /// Orders items from top to bottom, so the order they were found in does not matter.
    public init(_ items: [Item]) {
        self.items = items.sorted {
            ($0.frame[1], $0.frame[0], $0.kind, $0.name) < ($1.frame[1], $1.frame[0], $1.kind, $1.name)
        }
    }

    public init(text: String) {
        items = text.matches(of: /(?m)^(\w+) "(.*)" ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)$/).map {
            Item(
                kind: String($0.1), name: String($0.2), frame: [$0.3, $0.4, $0.5, $0.6].map { Double($0) ?? 0 })
        }
    }

    public var text: String {
        items.map { "\($0.kind) \"\($0.name)\" " + $0.frame.map { String($0) }.joined(separator: " ") + "\n" }.joined()
    }
}
