public struct AccessibilityChildBehavior: Hashable, Sendable {
    let n: Int
    public static let ignore = Self(n: 0), contain = Self(n: 1), combine = Self(n: 2)
}

public struct AccessibilityTraits: SetAlgebra, Sendable, OptionSet {
    public let rawValue: Int
    public init(rawValue: Int) { self.rawValue = rawValue }
    public static let isButton = Self(rawValue: 1), isHeader = Self(rawValue: 2), isSelected = Self(rawValue: 4),
        isLink = Self(rawValue: 8), isImage = Self(rawValue: 16), isStaticText = Self(rawValue: 32),
        isModal = Self(rawValue: 64), updatesFrequently = Self(rawValue: 128), isSearchField = Self(rawValue: 256),
        isToggle = Self(rawValue: 512), startsMediaSession = Self(rawValue: 1024), playsSound = Self(rawValue: 2048),
        isSummaryElement = Self(rawValue: 4096)
}

public enum AccessibilityAdjustmentDirection: Sendable { case increment, decrement }

public struct AccessibilityActionKind: Equatable, Sendable {
    let n: Int
    public static let `default` = Self(n: 0), escape = Self(n: 1), magicTap = Self(n: 2), delete = Self(n: 3)
}
