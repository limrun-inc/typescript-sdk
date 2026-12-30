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
    public static func convertToScreenCoordinates(_ rect: CGRect, in view: UIView) -> CGRect {
        view.convert(rect, to: nil)
    }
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

@MainActor @preconcurrency public protocol UIAccessibilityIdentification: AnyObject {
    var accessibilityIdentifier: String? { get set }
}
extension UIView: UIAccessibilityIdentification {}

/// Something that a screen reader can do with a view, chosen by name.
@MainActor @preconcurrency open class UIAccessibilityCustomAction: NSObject {
    public typealias Handler = (UIAccessibilityCustomAction) -> Bool
    open var name: String, image: UIImage?, actionHandler: Handler?, selector: Selector
    /// Not any object, since only those of Foundation can be asked to `perform` here.
    open weak var target: NSObject?
    public init(name: String, image: UIImage? = nil, actionHandler: Handler?) {
        (self.name, self.image, self.actionHandler, selector) = (name, image, actionHandler, Selector(""))
    }
    public init(name: String, image: UIImage? = nil, target: Any?, selector: Selector) {
        (self.name, self.image, self.target, self.selector) = (name, image, target as? NSObject, selector)
    }
}

/// Every object of UIKit can say what screen readers find in it. Only views do here.
public protocol _AccessibleObject: AnyObject {}
extension NSObject: _AccessibleObject {}
@MainActor extension _AccessibleObject {
    private var view: UIView? { self as? UIView }
    public var isAccessibilityElement: Bool { view?.isAccessibilityElement ?? false }
    public var accessibilityLabel: String? { view?.accessibilityLabel }
    public var accessibilityValue: String? { view?.accessibilityValue }
    public var accessibilityHint: String? { view?.accessibilityHint }
    public var accessibilityTraits: UIAccessibilityTraits { view?.accessibilityTraits ?? [] }
    public var accessibilityFrame: CGRect { view?.accessibilityFrame ?? .zero }
    public var accessibilityElementsHidden: Bool { view?.accessibilityElementsHidden ?? false }
    public var accessibilityElements: [Any]? { view?.accessibilityElements }
    public func accessibilityElementCount() -> Int { view?.accessibilityElementCount() ?? 0 }
    public var accessibilityCustomActions: [UIAccessibilityCustomAction]? { view?.accessibilityCustomActions }
    public func accessibilityActivate() -> Bool { view?.accessibilityActivate() ?? false }
    public func accessibilityElement(at index: Int) -> Any? { view?.accessibilityElement(at: index) }
}
