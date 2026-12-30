public struct Material: ShapeStyle {
    enum Thickness { case ultraThin, thin, regular, thick, bar }
    let thickness: Thickness
    /// The thickest one looks like the one before it.
    public static let ultraThinMaterial = Material(thickness: .ultraThin), thinMaterial = Material(thickness: .thin),
        regularMaterial = Material(thickness: .regular), thickMaterial = Material(thickness: .thick),
        ultraThickMaterial = thickMaterial, bar = Material(thickness: .bar)
    public static let ultraThin = ultraThinMaterial, thin = thinMaterial, regular = regularMaterial,
        thick = thickMaterial, ultraThick = ultraThickMaterial

    /// Specs/Materials/Material.md has the measurements.
    static func frost(_ thickness: Thickness, isDark: Bool) -> Frost {
        let blur: CGFloat = thickness == .ultraThin ? 22.5 : 30
        let (levels, chroma): ([Double], Double) =
            switch (thickness, isDark) {
            case (.ultraThin, false): ([0.345, 0.509, 0.667, 0.82, 0.96], 0.55)
            case (.thin, false): ([0.557, 0.686, 0.788, 0.875, 0.961], 0.54)
            case (.regular, false): ([0.774, 0.818, 0.88, 0.935, 0.962], 0.37)
            case (.thick, false): ([0.914, 0.925, 0.949, 0.965, 0.961], 0.17)
            case (.bar, false): ([0.698, 0.824, 0.938, 1, 0.969], 0.27)
            case (.ultraThin, true): ([0.12, 0.25, 0.391, 0.536, 0.693], 0.55)
            case (.thin, true): ([0.122, 0.216, 0.298, 0.384, 0.49], 0.54)
            case (.regular, true): ([0.122, 0.208, 0.251, 0.278, 0.325], 0.38)
            case (.thick, true): ([0.122, 0.153, 0.165, 0.161, 0.145], 0.18)
            case (.bar, true): ([0.072, 0.232, 0.291, 0.31, 0.341], 0.5)
            }
        return Frost(blur: blur, levels: levels, chroma: chroma)
    }
    public func _paint(_ e: EnvironmentValues) -> _Paint { .init(p: .material(thickness)) }
}

private struct BackgroundMaterialKey: EnvironmentKey { static let defaultValue: Material? = nil }
extension EnvironmentValues {
    /// Apps read and set it. Nothing here looks different on a material.
    public var backgroundMaterial: Material? {
        get { self[BackgroundMaterialKey.self] }
        set { self[BackgroundMaterialKey.self] = newValue }
    }
}
