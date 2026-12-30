public struct PresentationDetent: Hashable, Sendable {
    private enum Kind: Hashable { case medium, large, fraction(CGFloat), height(CGFloat) }
    private let kind: Kind
    var isLarge: Bool { kind == .large }
    public static let medium = Self(kind: .medium), large = Self(kind: .large)
    public static func fraction(_ f: CGFloat) -> Self { Self(kind: .fraction(f)) }
    public static func height(_ h: CGFloat) -> Self { Self(kind: .height(h)) }

    /// How high a card on a tablet is. Specs/Presentation/Sheet.md has the measurements.
    func height(ofCard largest: CGFloat) -> CGFloat {
        switch kind {
        case .medium: largest / 2 + 39.5
        case .large: largest
        case .fraction(let f): largest * f
        case .height(let h): min(h, largest)
        }
    }
    /// How high a sheet on a phone is, with the safe area below it.
    func height(on screen: CGFloat, _ insets: EdgeInsets) -> CGFloat {
        switch kind {
        case .medium: screen / 2 + insets.bottom
        case .large: screen - insets.top
        case .fraction(let f): (screen - insets.h) * f + insets.bottom
        case .height(let h): min(h + insets.bottom, screen - insets.top)
        }
    }
}

public struct PresentationBackgroundInteraction: Sendable {
    public static let automatic = Self(), enabled = Self(), disabled = Self()
    public static func enabled(upThrough: PresentationDetent) -> Self { Self() }
}

public struct PresentationContentInteraction: Sendable {
    public static let automatic = Self(), resizes = Self(), scrolls = Self()
}

public struct PresentationAdaptation: Sendable {
    public static let automatic = Self(), none = Self(), popover = Self(), sheet = Self(), fullScreenCover = Self()
}

public enum PopoverAttachmentAnchor: Sendable { case rect, point(UnitPoint) }
