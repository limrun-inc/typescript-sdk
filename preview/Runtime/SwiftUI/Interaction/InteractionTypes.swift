public struct SensoryFeedback: Equatable, Sendable {
    public static let success = Self(), warning = Self(), error = Self(), selection = Self(), increase = Self(),
        decrease = Self(), start = Self(), stop = Self(), alignment = Self(), levelChange = Self(), impact = Self()
    public enum Weight: Sendable { case light, medium, heavy }
    public enum Flexibility: Sendable { case rigid, solid, soft }
    public static func impact(weight: Weight = .medium, intensity: Double = 1) -> Self { Self() }
    public static func impact(flexibility: Flexibility, intensity: Double = 1) -> Self { Self() }
}

public struct KeyEquivalent: Hashable, Sendable, ExpressibleByExtendedGraphemeClusterLiteral {
    public let character: Character
    public init(_ c: Character) { character = c }
    public init(extendedGraphemeClusterLiteral c: Character) { character = c }
    public static let `return` = Self("\r"), escape = Self("\u{1B}"), delete = Self("\u{8}"), space = Self(" "),
        tab = Self("\t"), upArrow = Self("\u{F700}"), downArrow = Self("\u{F701}"), leftArrow = Self("\u{F702}"),
        rightArrow = Self("\u{F703}")
}

public struct EventModifiers: OptionSet, Sendable {
    public let rawValue: Int
    public init(rawValue: Int) { self.rawValue = rawValue }
    public static let command = Self(rawValue: 1), shift = Self(rawValue: 2), option = Self(rawValue: 4),
        control = Self(rawValue: 8)
}

public struct KeyboardShortcut: Sendable { public static let defaultAction = Self(), cancelAction = Self() }

public enum Visibility: Hashable, CaseIterable, Sendable { case automatic, visible, hidden }
