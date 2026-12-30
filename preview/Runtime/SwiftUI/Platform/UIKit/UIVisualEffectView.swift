open class UIVisualEffect: NSObject, @unchecked Sendable {
    /// What a view with the effect shows behind its content.
    @MainActor func material(in view: UIView) -> Layers.Material? { nil }
}

public final class UIBlurEffect: UIVisualEffect, @unchecked Sendable {
    public enum Style: Int, Sendable {
        case extraLight, light, dark, regular = 4, prominent, systemUltraThinMaterial, systemThinMaterial,
            systemMaterial, systemThickMaterial, systemChromeMaterial, systemUltraThinMaterialLight,
            systemThinMaterialLight, systemMaterialLight, systemThickMaterialLight, systemChromeMaterialLight,
            systemUltraThinMaterialDark, systemThinMaterialDark, systemMaterialDark, systemThickMaterialDark,
            systemChromeMaterialDark
    }
    let style: Style
    public init(style: Style) { self.style = style }

    @MainActor override func material(in view: UIView) -> Layers.Material? {
        .frosted(Self.frost(style, isDark: view.traitCollection.userInterfaceStyle == .dark))
    }
    /// Specs/Materials/Material.md has the measurements.
    static func frost(_ style: Style, isDark: Bool) -> Frost {
        // The ones from before iOS 13 make colors more vivid and mix them with one gray.
        func old(_ blur: CGFloat, _ black: Double, _ white: Double) -> Frost {
            let levels = (0..<5).map { black + (white - black) * Double($0) / 4 }
            return Frost(blur: blur, levels: levels, chroma: white - black, saturation: 1.8)
        }
        switch style {
        case .extraLight: return old(20, 0.776, 0.976)
        case .light: return old(29, 0.302, 1)
        case .dark: return old(19.5, 0.078, 0.349)
        case .regular: return frost(isDark ? .dark : .light, isDark: isDark)
        case .prominent: return frost(isDark ? .dark : .extraLight, isDark: isDark)
        case .systemUltraThinMaterial: return Material.frost(.ultraThin, isDark: isDark)
        case .systemThinMaterial: return Material.frost(.thin, isDark: isDark)
        case .systemMaterial: return Material.frost(.regular, isDark: isDark)
        case .systemThickMaterial: return Material.frost(.thick, isDark: isDark)
        case .systemChromeMaterial: return Material.frost(.bar, isDark: isDark)
        case .systemUltraThinMaterialLight: return Material.frost(.ultraThin, isDark: false)
        case .systemThinMaterialLight: return Material.frost(.thin, isDark: false)
        case .systemMaterialLight: return Material.frost(.regular, isDark: false)
        case .systemThickMaterialLight: return Material.frost(.thick, isDark: false)
        case .systemChromeMaterialLight: return Material.frost(.bar, isDark: false)
        case .systemUltraThinMaterialDark: return Material.frost(.ultraThin, isDark: true)
        case .systemThinMaterialDark: return Material.frost(.thin, isDark: true)
        case .systemMaterialDark: return Material.frost(.regular, isDark: true)
        case .systemThickMaterialDark: return Material.frost(.thick, isDark: true)
        case .systemChromeMaterialDark: return Material.frost(.bar, isDark: true)
        }
    }
}
public enum UIVibrancyEffectStyle: Int, Sendable {
    case label, secondaryLabel, tertiaryLabel, quaternaryLabel, fill, secondaryFill, tertiaryFill, separator
}
/// Lets the blur around it show through its content. Here the content keeps its own colors.
public final class UIVibrancyEffect: UIVisualEffect, @unchecked Sendable {
    public init(blurEffect: UIBlurEffect) {}
    public init(blurEffect: UIBlurEffect, style: UIVibrancyEffectStyle) {}
}
public final class UIGlassEffect: UIVisualEffect, @unchecked Sendable {
    public enum Style: Int, Sendable { case regular, clear }
    private let style: Style
    public var tintColor: UIColor?, isInteractive = false
    public init(style: Style = .regular) { self.style = style }
    @MainActor override func material(in view: UIView) -> Layers.Material? {
        let looks = view.appearance
        let tint = tintColor?.color.rgba(currentTraits)
        return .glass(style == .clear ? SystemGlass.clear(looks, tint: tint) : SystemGlass.regular(looks, tint: tint))
    }
}

@MainActor @preconcurrency open class UIVisualEffectView: UIView {
    /// `UIView.animate` can fade an effect in and out.
    open var effect: UIVisualEffect? { didSet { _viewChanged(from: oldValue, to: effect) } }
    /// What the app shows on top goes in here.
    public let contentView = UIView()
    public init(effect: UIVisualEffect? = nil) {
        self.effect = effect
        super.init(frame: .zero)
        contentView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        addSubview(contentView)
    }
    public required init?(coder: NSCoder) { nil }
    override var contents: (Contents, CGRect)? {
        effect?.material(in: self).map { (.material(layer.silhouette, $0), bounds) }
    }
}
