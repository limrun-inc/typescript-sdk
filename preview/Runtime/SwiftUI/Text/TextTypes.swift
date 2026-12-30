public struct _TextSelection: Equatable, Sendable {
    let on: Bool
    public static let enabled = Self(on: true), disabled = Self(on: false)
}
