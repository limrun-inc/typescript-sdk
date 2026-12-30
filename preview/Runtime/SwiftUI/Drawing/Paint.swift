/// What a style paints with once the environment is known.
indirect enum Paint {
    case color(RGBA)
    case gradient(GradientFill)
    case material(Material.Thickness)
    case image(String)
    case level(Paint, Double)

    var solid: RGBA? { fill.solid }
    var fill: Fill {
        switch self {
        case .color(let c): .color(c)
        case .gradient(let g): .gradient(g)
        case .level(let p, let o): p.fill.faded(o)
        case .material: .color(RGBA(0.5, 0.5, 0.5, 0.7))
        case .image: .color(.clear)
        }
    }
    /// What a layer with this shape shows.
    @MainActor func contents(in shape: Silhouette, _ e: EnvironmentValues) -> Contents {
        switch self {
        case .material(let m): return .material(shape, .frosted(Material.frost(m, isDark: e.colorScheme == .dark)))
        case .level(.material(let m), let o):
            return .material(shape, .frosted(Material.frost(m, isDark: e.colorScheme == .dark).faded(o)))
        case .image(let url): return .image(ImageContents(url: url))
        default:
            if let c = solid, c.a == 0 { return .none }
            return .fill(shape, fill)
        }
    }
}

public struct _Paint { let p: Paint }
