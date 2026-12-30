public enum TextAlignment: Hashable, CaseIterable, Sendable {
    case leading, center, trailing
    var fraction: CGFloat { self == .leading ? 0 : self == .center ? 0.5 : 1 }
}
