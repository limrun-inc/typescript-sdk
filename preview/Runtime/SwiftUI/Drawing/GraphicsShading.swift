import Graphics
import Layers

extension GraphicsContext {
    /// What a shape is painted with.
    public struct Shading {
        enum Kind {
            case style(any ShapeStyle)
            case linear(Gradient, CGPoint, CGPoint)
            case radial(Gradient, CGPoint, CGFloat, CGFloat)
            case conic(Gradient, CGPoint, Angle)
        }
        let kind: Kind
        public static var foreground: Shading { style(ForegroundStyle()) }
        public static func color(_ c: Color) -> Shading { style(c) }
        public static func color(
            _ space: Color.RGBColorSpace = .sRGB, red: Double, green: Double, blue: Double, opacity: Double = 1
        ) -> Shading { style(Color(space, red: red, green: green, blue: blue, opacity: opacity)) }
        public static func color(
            _ space: Color.RGBColorSpace = .sRGB, white: Double, opacity: Double = 1
        ) -> Shading { style(Color(space, red: white, green: white, blue: white, opacity: opacity)) }
        public static func style<S: ShapeStyle>(_ s: S) -> Shading { .init(kind: .style(s)) }
        /// The points are in the canvas's coordinates.
        public static func linearGradient(_ g: Gradient, startPoint: CGPoint, endPoint: CGPoint) -> Shading {
            .init(kind: .linear(g, startPoint, endPoint))
        }
        public static func radialGradient(
            _ g: Gradient, center: CGPoint, startRadius: CGFloat, endRadius: CGFloat
        ) -> Shading { .init(kind: .radial(g, center, startRadius, endRadius)) }
        public static func conicGradient(_ g: Gradient, center: CGPoint, angle: Angle = .zero) -> Shading {
            .init(kind: .conic(g, center, angle))
        }

        /// The same for text and images, whose gradients go from one of their sides to the other.
        var anyStyle: any ShapeStyle {
            switch kind {
            case .style(let style): style
            case .linear(let g, let a, let b):
                LinearGradient(
                    gradient: g, startPoint: abs(b.x - a.x) > abs(b.y - a.y) ? .leading : .top,
                    endPoint: abs(b.x - a.x) > abs(b.y - a.y) ? .trailing : .bottom)
            case .radial(let g, _, let r0, let r1):
                RadialGradient(gradient: g, center: .center, startRadius: r0, endRadius: r1)
            case .conic(let g, _, let angle): AngularGradient(gradient: g, center: .center, angle: angle)
            }
        }
    }

    public struct BlendMode: Equatable, Sendable {
        let blend: Blend
        public static let normal = Self(blend: .normal), multiply = Self(blend: .multiply),
            screen = Self(blend: .screen), overlay = Self(blend: .overlay), darken = Self(blend: .darken),
            lighten = Self(blend: .lighten), colorDodge = Self(blend: .colorDodge),
            colorBurn = Self(blend: .colorBurn), softLight = Self(blend: .softLight),
            hardLight = Self(blend: .hardLight), difference = Self(blend: .difference),
            exclusion = Self(blend: .exclusion), hue = Self(blend: .hue), saturation = Self(blend: .saturation),
            color = Self(blend: .color), luminosity = Self(blend: .luminosity),
            sourceAtop = Self(blend: .sourceAtop), destinationOver = Self(blend: .destinationOver),
            destinationOut = Self(blend: .destinationOut), plusDarker = Self(blend: .plusDarker),
            plusLighter = Self(blend: .plusLighter)
    }

    public struct BlurOptions: OptionSet, Sendable {
        public let rawValue: UInt32
        public init(rawValue: UInt32) { self.rawValue = rawValue }
        public static let opaque = Self(rawValue: 1), dithersResult = Self(rawValue: 2)
    }

    /// Changes everything that is drawn after it is added.
    public struct Filter {
        /// Lengths follow the transform of the moment the filter is added.
        let change: (EnvironmentValues, CGAffineTransform, CGFloat) -> (inout LayerProperties) -> Void
        private static func plain(_ filter: Layers.Filter) -> Self { .init { _, _, _ in { $0.filters = [filter] } } }

        public static func blur(radius: CGFloat, options: BlurOptions = []) -> Self {
            .init { _, _, scale in { $0.filters = [.blur(radius * scale)] } }
        }
        public static func shadow(
            color: Color = Color.black.opacity(0.33), radius: CGFloat, x: CGFloat = 0, y: CGFloat = 0
        ) -> Self {
            .init { environment, m, scale in
                let shadow = Shadow(
                    color: color.rgba(environment), blur: radius * scale,
                    offset: CGSize(width: m.a * x + m.c * y, height: m.b * x + m.d * y))
                return { $0.shadow = shadow }
            }
        }
        public static func colorMultiply(_ color: Color) -> Self {
            .init { environment, _, _ in
                let color = color.rgba(environment)
                return { $0.filters = [.multiply(color)] }
            }
        }
        /// Moves the points of the drawing, seen from the coordinates of the moment the filter is added.
        public static func projectionTransform(_ matrix: ProjectionTransform) -> Self {
            .init { _, m, _ in
                let moved = ProjectionTransform(m.inverted()).concatenating(matrix)
                    .concatenating(ProjectionTransform(m)).matrix
                return { $0.transform.matrix = moved }
            }
        }
        /// Paints what covers enough with one color, and drops the rest.
        public static func alphaThreshold(min: Double, max: Double = 1, color: Color = .black) -> Self {
            .init { environment, _, _ in
                let color = color.rgba(environment)
                return { $0.filters = [.alphaThreshold(min: min, max: max, color)] }
            }
        }
        public static func brightness(_ amount: Double) -> Self { plain(.brightness(amount)) }
        public static func contrast(_ amount: Double) -> Self { plain(.contrast(amount)) }
        public static func saturation(_ amount: Double) -> Self { plain(.saturation(amount)) }
        public static func grayscale(_ amount: Double) -> Self { plain(.grayscale(amount)) }
        public static func hueRotation(_ angle: Angle) -> Self { plain(.hueRotation(angle.radians)) }
        public static func colorInvert(_ amount: Double = 1) -> Self { plain(.invert(amount)) }
    }
}
