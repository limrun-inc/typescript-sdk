enum ListStyleKind {
    case insetGrouped, grouped, plain
    /// In the first and in the middle column of a split view. Specs/Navigation/SplitView.md has the measurements.
    case sidebar, column
    var isInColumn: Bool { self == .sidebar || self == .column }
    /// The space beside the rows, and inside them.
    @MainActor var side: CGFloat { isInColumn ? 16 : self == .insetGrouped ? Session.shared.device.margin : 0 }
    @MainActor var rowInset: CGFloat {
        self == .sidebar ? 16 : self == .column ? 8 : self == .plain ? 16 : Session.shared.device.rowInset
    }
}

public struct _ListStyle: Sendable {
    let k: ListStyleKind
    public static let automatic = Self(k: .insetGrouped), insetGrouped = Self(k: .insetGrouped),
        grouped = Self(k: .grouped), plain = Self(k: .plain), inset = Self(k: .plain), sidebar = Self(k: .insetGrouped)
}

public struct InsetGroupedListStyle { public init() {} }

public struct GroupedListStyle { public init() {} }

public struct PlainListStyle { public init() {} }

public struct _FormStyle: Sendable { public static let automatic = Self(), grouped = Self(), columns = Self() }

public enum Prominence: Sendable { case standard, increased }
