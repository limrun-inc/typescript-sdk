public enum ColorScheme: CaseIterable, Hashable, Sendable { case light, dark }

public enum ScenePhase: Comparable, Hashable, Sendable { case background, inactive, active }

public enum UserInterfaceSizeClass: Hashable, Sendable { case compact, regular }

public enum ControlSize: CaseIterable, Hashable, Sendable { case mini, small, regular, large, extraLarge }

public enum ColorSchemeContrast: CaseIterable, Hashable, Sendable { case standard, increased }

public enum DynamicTypeSize: Hashable, Comparable, CaseIterable, Sendable {
    case xSmall, small, medium, large, xLarge, xxLarge, xxxLarge, accessibility1, accessibility2, accessibility3,
        accessibility4, accessibility5
    public var isAccessibilitySize: Bool { self >= .accessibility1 }
}

extension Binding where Value == PresentationMode { public func dismiss() { wrappedValue.d() } }

public enum EditMode: Hashable, Sendable {
    case inactive, transient, active
    public var isEditing: Bool { self != .inactive }
}

public struct RedactionReasons: OptionSet, Sendable {
    public let rawValue: Int
    public init(rawValue: Int) { self.rawValue = rawValue }
    public static let placeholder = Self(rawValue: 1), privacy = Self(rawValue: 2), invalidated = Self(rawValue: 4)
}

/// The older name of `DynamicTypeSize`, with the same steps.
public enum ContentSizeCategory: Int, Hashable, CaseIterable, Comparable, Sendable {
    case extraSmall, small, medium, large, extraLarge, extraExtraLarge, extraExtraExtraLarge, accessibilityMedium,
        accessibilityLarge, accessibilityExtraLarge, accessibilityExtraExtraLarge, accessibilityExtraExtraExtraLarge
    public var isAccessibilityCategory: Bool { self >= .accessibilityMedium }
    public static func < (a: Self, b: Self) -> Bool { a.rawValue < b.rawValue }
}

extension EnvironmentValues {
    public var sizeCategory: ContentSizeCategory {
        get { ContentSizeCategory(rawValue: DynamicTypeSize.allCases.firstIndex(of: dynamicTypeSize)!)! }
        set { dynamicTypeSize = DynamicTypeSize.allCases[newValue.rawValue] }
    }
    public var accessibilityEnabled: Bool {
        get { false }
        set {}
    }
}

public struct ButtonBorderShape: Sendable {
    enum Kind { case capsule, rounded(CGFloat?), circle }
    let kind: Kind
    public static let automatic = Self(kind: .capsule), capsule = Self(kind: .capsule),
        roundedRectangle = Self(kind: .rounded(nil)), circle = Self(kind: .circle)
    public static func roundedRectangle(radius: CGFloat) -> Self { Self(kind: .rounded(radius)) }

    var isCircle: Bool { if case .circle = kind { true } else { false } }
}

/// Where a scroll view starts, which place it keeps when its size or its content's changes, and where content goes
/// that is shorter than it.
struct ScrollAnchors { var start: UnitPoint?, change: UnitPoint?, short: UnitPoint? }

public struct ListSectionSpacing: Sendable {
    /// Between two sections, and between a section and the header of the next one. Nil means as usual.
    let gaps: (plain: CGFloat, beforeHeader: CGFloat)?
    public static let `default` = Self(gaps: nil), compact = Self(gaps: (12, 16))
    public static func custom(_ v: CGFloat) -> Self { Self(gaps: (v, v + 10)) }
}

/// What effects do to a symbol in this frame. `shift` is in shares of the font size.
struct SymbolLook {
    var opacity = 1.0, scale = 1.0, shift = 0.0, angle = 0.0
    func with(_ other: Self) -> Self {
        Self(
            opacity: opacity * other.opacity, scale: scale * other.scale, shift: shift + other.shift,
            angle: angle + other.angle)
    }
}
