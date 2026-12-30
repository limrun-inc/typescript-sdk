import Layers

/// The app's `[[ stitchable ]]` Metal functions, by name: `ShaderLibrary.ripple(.float(time))`.
@dynamicMemberLookup public struct ShaderLibrary: Hashable, Sendable {
    public static let `default` = ShaderLibrary()
    /// All Metal files of an app become one library.
    public static func bundle(_ bundle: Bundle) -> ShaderLibrary { .default }
    public static subscript(dynamicMember name: String) -> ShaderFunction { .init(library: .default, name: name) }
    public subscript(dynamicMember name: String) -> ShaderFunction { .init(library: self, name: name) }
}

@dynamicCallable public struct ShaderFunction: Hashable, Sendable {
    public var library: ShaderLibrary, name: String
    public init(library: ShaderLibrary, name: String) { (self.library, self.name) = (library, name) }
    public func dynamicallyCall(withArguments arguments: [Shader.Argument]) -> Shader {
        Shader(function: self, arguments: arguments)
    }
}

public struct Shader: Equatable, Sendable {
    public struct Argument: Equatable, Sendable {
        enum Kind { case numbers, color, bounds }
        var kind = Kind.numbers, numbers = SIMD4<Float>.zero, color = Color.clear
        private init(_ a: Double, _ b: Double = 0, _ c: Double = 0, _ d: Double = 0) {
            numbers = SIMD4(Float(a), Float(b), Float(c), Float(d))
        }
        private init(kind: Kind) { self.kind = kind }

        public static func float<T: BinaryFloatingPoint>(_ x: T) -> Self { .init(Double(x)) }
        public static func float2<T: BinaryFloatingPoint>(_ x: T, _ y: T) -> Self { .init(Double(x), Double(y)) }
        public static func float3<T: BinaryFloatingPoint>(_ x: T, _ y: T, _ z: T) -> Self {
            .init(Double(x), Double(y), Double(z))
        }
        public static func float4<T: BinaryFloatingPoint>(_ x: T, _ y: T, _ z: T, _ w: T) -> Self {
            .init(Double(x), Double(y), Double(z), Double(w))
        }
        public static func float2(_ p: CGPoint) -> Self { .init(p.x, p.y) }
        public static func float2(_ s: CGSize) -> Self { .init(s.width, s.height) }
        public static func color(_ color: Color) -> Self {
            var argument = Self(kind: .color)
            argument.color = color
            return argument
        }
        /// The place and size of the view.
        public static var boundingRect: Self { .init(kind: .bounds) }
    }
    public var function: ShaderFunction, arguments: [Argument], dithersColor = false
    public init(function: ShaderFunction, arguments: [Argument]) {
        (self.function, self.arguments) = (function, arguments)
    }

    enum Role { case color, distortion, layer }
    /// Nil, with a warning, if the app has no such function or it takes something else.
    @MainActor func effect(_ role: Role, reach: CGSize = .zero, size: CGSize, _ env: EnvironmentValues) -> ShaderEffect?
    {
        guard let known = _shaders?.functions.first(where: { $0.name == function.name && $0.parameters != nil }) else {
            Host.warn("There is no [[ stitchable ]] Metal function named \(function.name).")
            return nil
        }
        let wanted = Array(known.parameters!.dropFirst(role == .distortion ? 1 : 2))
        guard wanted.count == arguments.count else {
            Host.warn("\(function.name) needs \(wanted.count) arguments and got \(arguments.count).")
            return nil
        }
        ShaderEffect.library = _shaders!.code
        var texts = ["position"]
        if role == .color { texts.append("layerSample(position)") }
        if role == .layer { texts.append("0u") }
        let parts = ["f32": ".x", "vec2<f32>": ".xy", "vec3<f32>": ".xyz"]
        for (n, type) in wanted.enumerated() {
            texts.append(
                type == "i32" || type == "u32"
                    ? "\(type)(data[start + \(n)].x)" : "data[start + \(n)]\(parts[type] ?? "")")
        }
        let call = "\(function.name)_(\(texts.joined(separator: ", ")))"
        return ShaderEffect(
            call: role == .distortion ? "layerSample(\(call))" : call,
            values: arguments.map {
                switch $0.kind {
                case .numbers: return $0.numbers
                case .bounds: return SIMD4(0, 0, Float(size.width), Float(size.height))
                case .color:
                    let c = $0.color.rgba(env)
                    let a = Float(c.a)
                    return SIMD4(Float(c.r) * a, Float(c.g) * a, Float(c.b) * a, a)
                }
            }, reach: reach)
    }
    @MainActor func apply(_ role: Role, _ reach: CGSize, _ element: EffectElement, _ look: inout LayerProperties) {
        if let effect = effect(role, reach: reach, size: element.frame.size, element.env) {
            look.filters = [.shader(effect)]
        }
    }
}

extension View {
    private func shader(_ shader: Shader, _ role: Shader.Role, _ reach: CGSize, _ isEnabled: Bool) -> some View {
        fx { if isEnabled { shader.apply(role, reach, $0, &$1) } }
    }
    public func colorEffect(_ shader: Shader, isEnabled: Bool = true) -> some View {
        self.shader(shader, .color, .zero, isEnabled)
    }
    public func distortionEffect(_ shader: Shader, maxSampleOffset: CGSize, isEnabled: Bool = true) -> some View {
        self.shader(shader, .distortion, maxSampleOffset, isEnabled)
    }
    public func layerEffect(_ shader: Shader, maxSampleOffset: CGSize, isEnabled: Bool = true) -> some View {
        self.shader(shader, .layer, maxSampleOffset, isEnabled)
    }
}
