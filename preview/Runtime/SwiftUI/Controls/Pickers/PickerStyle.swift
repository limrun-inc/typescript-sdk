enum PickerKind { case automatic, menu, segmented, inline, wheel, navigationLink, palette }

public struct _PickerStyle: Sendable {
    let k: PickerKind
    public static let automatic = Self(k: .automatic), menu = Self(k: .menu), segmented = Self(k: .segmented),
        inline = Self(k: .inline), wheel = Self(k: .wheel), navigationLink = Self(k: .navigationLink),
        palette = Self(k: .segmented)
}

public struct SegmentedPickerStyle { public init() {} }

public struct MenuPickerStyle { public init() {} }

public struct WheelPickerStyle { public init() {} }

public struct InlinePickerStyle { public init() {} }

extension View {
    public func pickerStyle(_ s: _PickerStyle) -> some View { env { $0.f.pickerStyle = s.k } }

    public func pickerStyle(_ s: SegmentedPickerStyle) -> some View { env { $0.f.pickerStyle = .segmented } }

    public func pickerStyle(_ s: MenuPickerStyle) -> some View { env { $0.f.pickerStyle = .menu } }

    public func pickerStyle(_ s: WheelPickerStyle) -> some View { env { $0.f.pickerStyle = .wheel } }

    public func pickerStyle(_ s: InlinePickerStyle) -> some View { env { $0.f.pickerStyle = .inline } }
}
