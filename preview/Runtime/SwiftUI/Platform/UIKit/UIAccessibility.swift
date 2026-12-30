// The browser does not tell apps about these, except for motion.
@MainActor public enum UIAccessibility {
    public static var isReduceMotionEnabled: Bool { currentTraits.accessibilityReduceMotion }
    public static var isVoiceOverRunning: Bool { false }
    public static var isBoldTextEnabled: Bool { false }
    public static var isReduceTransparencyEnabled: Bool { false }
    public static var isInvertColorsEnabled: Bool { false }
    public static var isDarkerSystemColorsEnabled: Bool { currentTraits.colorSchemeContrast == .increased }
    public static var shouldDifferentiateWithoutColor: Bool { false }
    public static var isVideoAutoplayEnabled: Bool { true }
    nonisolated public static let
        reduceMotionStatusDidChangeNotification = Notification.Name(
            "UIAccessibilityReduceMotionStatusDidChangeNotification"),
        voiceOverStatusDidChangeNotification = Notification.Name("UIAccessibilityVoiceOverStatusDidChangeNotification")
}
public enum AccessibilitySettings {
    public static var animatedImagesEnabled: Bool { true }
    public static let animatedImagesEnabledDidChangeNotification = Notification.Name("AXAnimatedImagesEnabledDidChange")
}
public func AXAnimatedImagesEnabled() -> Bool { true }
public struct UIAccessibilityTraits: OptionSet, Sendable {
    public let rawValue: UInt64
    public init(rawValue: UInt64) { self.rawValue = rawValue }
    public static let none: Self = [], button = Self(rawValue: 1), link = Self(rawValue: 2),
        image = Self(rawValue: 4), selected = Self(rawValue: 8), staticText = Self(rawValue: 64),
        header = Self(rawValue: 1 << 16), notEnabled = Self(rawValue: 256),
        updatesFrequently = Self(rawValue: 512), adjustable = Self(rawValue: 4096)
}
