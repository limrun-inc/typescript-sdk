/// UIKit's names for the steps of `DynamicTypeSize`.
public struct UIContentSizeCategory: RawRepresentable, Hashable, Comparable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    private static let all: [Self] = [
        .extraSmall, .small, .medium, .large, .extraLarge, .extraExtraLarge, .extraExtraExtraLarge,
        .accessibilityMedium, .accessibilityLarge, .accessibilityExtraLarge, .accessibilityExtraExtraLarge,
        .accessibilityExtraExtraExtraLarge,
    ]
    public static let unspecified = Self(rawValue: "_UICTContentSizeCategoryUnspecified"),
        extraSmall = Self(rawValue: "UICTContentSizeCategoryXS"), small = Self(rawValue: "UICTContentSizeCategoryS"),
        medium = Self(rawValue: "UICTContentSizeCategoryM"), large = Self(rawValue: "UICTContentSizeCategoryL"),
        extraLarge = Self(rawValue: "UICTContentSizeCategoryXL"),
        extraExtraLarge = Self(rawValue: "UICTContentSizeCategoryXXL"),
        extraExtraExtraLarge = Self(rawValue: "UICTContentSizeCategoryXXXL"),
        accessibilityMedium = Self(rawValue: "UICTContentSizeCategoryAccessibilityM"),
        accessibilityLarge = Self(rawValue: "UICTContentSizeCategoryAccessibilityL"),
        accessibilityExtraLarge = Self(rawValue: "UICTContentSizeCategoryAccessibilityXL"),
        accessibilityExtraExtraLarge = Self(rawValue: "UICTContentSizeCategoryAccessibilityXXL"),
        accessibilityExtraExtraExtraLarge = Self(rawValue: "UICTContentSizeCategoryAccessibilityXXXL")

    init(_ size: DynamicTypeSize) { self = Self.all[size.step] }
    var size: DynamicTypeSize { Self.all.firstIndex(of: self).map { DynamicTypeSize.allCases[$0] } ?? .large }
    public var isAccessibilityCategory: Bool { size.isAccessibilitySize }
    public static func < (a: Self, b: Self) -> Bool { a.size < b.size }
}
