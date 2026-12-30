extension View {
    public func geometryGroup() -> Self { self }

    public func drawingGroup(opaque: Bool = false, colorMode: ColorRenderingMode = .nonLinear) -> some View { self }

    public func privacySensitive(_ on: Bool = true) -> some View { self }

    public func equatable() -> some View { self }

    public func onContinueUserActivity(_ s: String, perform: @escaping (NSUserActivity) -> Void) -> some View { self }

    public func sensoryFeedback<T: Equatable>(_ f: SensoryFeedback, trigger: T) -> some View { self }

    public func sensoryFeedback<T: Equatable>(_ f: SensoryFeedback, trigger: T, condition: @escaping (T, T) -> Bool)
        -> some View
    { self }

    public func sensoryFeedback<T: Equatable>(trigger: T, _ f: @escaping (T, T) -> SensoryFeedback?) -> some View {
        self
    }

    public func defersSystemGestures(on: Edge.Set) -> some View { self }

    public func previewDisplayName(_ n: String?) -> some View { self }

    public func previewLayout(_ l: PreviewLayout) -> some View { self }

    public func previewDevice(_ d: PreviewDevice?) -> some View { self }

    public func userActivity(_ s: String, isActive: Bool = true, _ f: @escaping (Any) -> Void) -> some View { self }
}

/// The person who looks at the preview picks the device.
public struct PreviewDevice: RawRepresentable, ExpressibleByStringLiteral, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public init(stringLiteral name: String) { rawValue = name }
}
