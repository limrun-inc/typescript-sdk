public enum UIUserInterfaceStyle: Int, Sendable { case unspecified, light, dark }
public enum UIUserInterfaceSizeClass: Int, Sendable { case unspecified, compact, regular }

public final class UITraitCollection: NSObject, @unchecked Sendable {
    public let userInterfaceStyle: UIUserInterfaceStyle, displayScale: CGFloat
    let textSize: DynamicTypeSize
    init(_ s: UIUserInterfaceStyle, _ textSize: DynamicTypeSize = .large) {
        userInterfaceStyle = s
        self.textSize = textSize
        displayScale = 3
    }
    public convenience init(userInterfaceStyle s: UIUserInterfaceStyle) { self.init(s) }
    /// Of the screen, because there is one.
    public static var current: UITraitCollection {
        UITraitCollection(currentTraits.colorScheme == .dark ? .dark : .light, currentTraits.dynamicTypeSize)
    }
    public convenience init(preferredContentSizeCategory category: UIContentSizeCategory) {
        self.init(.unspecified, category.size)
    }
    public var preferredContentSizeCategory: UIContentSizeCategory { UIContentSizeCategory(textSize) }
    public var horizontalSizeClass: UIUserInterfaceSizeClass { Self.of(device.across) }
    public var verticalSizeClass: UIUserInterfaceSizeClass { Self.of(device.down) }
    public var userInterfaceIdiom: UIDevice.Idiom { device.isPad ? .pad : .phone }
    private var device: DeviceShape { MainActor.assumeIsolated { Session.shared.device } }
    private static func of(_ size: UserInterfaceSizeClass) -> UIUserInterfaceSizeClass {
        size == .regular ? .regular : .compact
    }
    public func hasDifferentColorAppearance(comparedTo other: UITraitCollection?) -> Bool {
        userInterfaceStyle != other?.userInterfaceStyle
    }
}
