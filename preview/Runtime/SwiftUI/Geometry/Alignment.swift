public protocol AlignmentID { static func defaultValue(in context: ViewDimensions) -> CGFloat }

public struct ViewDimensions {
    let e: LayoutElement, own: Bool
    public let width, height: CGFloat
    public subscript(g: HorizontalAlignment) -> CGFloat { self[explicit: g] ?? g.id.defaultValue(in: self) }
    public subscript(g: VerticalAlignment) -> CGFloat { self[explicit: g] ?? g.id.defaultValue(in: self) }
    public subscript(explicit g: HorizontalAlignment) -> CGFloat? {
        let size = CGSize(width: width, height: height)
        return MainActor.assumeIsolated { own ? e.explicitH(g, size) : e.passedH(g, size) }
    }
    public subscript(explicit g: VerticalAlignment) -> CGFloat? {
        let size = CGSize(width: width, height: height)
        return MainActor.assumeIsolated { own ? e.explicitV(g, size) : e.passedV(g, size) }
    }
}

public struct HorizontalAlignment: Equatable, @unchecked Sendable {
    let id: any AlignmentID.Type
    public init(_ id: any AlignmentID.Type) { self.id = id }
    public static func == (a: Self, b: Self) -> Bool { a.id == b.id }
    enum L: AlignmentID { static func defaultValue(in c: ViewDimensions) -> CGFloat { 0 } }
    enum C: AlignmentID { static func defaultValue(in c: ViewDimensions) -> CGFloat { c.width / 2 } }
    enum T: AlignmentID { static func defaultValue(in c: ViewDimensions) -> CGFloat { c.width } }
    public static let leading = Self(L.self), center = Self(C.self), trailing = Self(T.self)
    enum RowL: AlignmentID { static func defaultValue(in c: ViewDimensions) -> CGFloat { 0 } }
    enum RowT: AlignmentID { static func defaultValue(in c: ViewDimensions) -> CGFloat { c.width } }
    public static let listRowSeparatorLeading = Self(RowL.self), listRowSeparatorTrailing = Self(RowT.self)
    var frac: CGFloat { self == .leading ? 0 : self == .trailing ? 1 : 0.5 }
}

public struct VerticalAlignment: Equatable, @unchecked Sendable {
    let id: any AlignmentID.Type
    public init(_ id: any AlignmentID.Type) { self.id = id }
    public static func == (a: Self, b: Self) -> Bool { a.id == b.id }
    enum T: AlignmentID { static func defaultValue(in c: ViewDimensions) -> CGFloat { 0 } }
    enum C: AlignmentID { static func defaultValue(in c: ViewDimensions) -> CGFloat { c.height / 2 } }
    enum B: AlignmentID { static func defaultValue(in c: ViewDimensions) -> CGFloat { c.height } }
    enum F: AlignmentID { static func defaultValue(in c: ViewDimensions) -> CGFloat { c.height } }
    enum La: AlignmentID { static func defaultValue(in c: ViewDimensions) -> CGFloat { c.height } }
    public static let top = Self(T.self), center = Self(C.self), bottom = Self(B.self),
        firstTextBaseline = Self(F.self), lastTextBaseline = Self(La.self)
    var frac: CGFloat { self == .top ? 0 : self == .center ? 0.5 : 1 }
}

public struct Alignment: Equatable, Sendable {
    public var horizontal: HorizontalAlignment, vertical: VerticalAlignment
    public init(horizontal: HorizontalAlignment, vertical: VerticalAlignment) {
        self.horizontal = horizontal
        self.vertical = vertical
    }
    public static let center = Alignment(horizontal: .center, vertical: .center),
        leading = Alignment(horizontal: .leading, vertical: .center),
        trailing = Alignment(horizontal: .trailing, vertical: .center)
    public static let top = Alignment(horizontal: .center, vertical: .top),
        bottom = Alignment(horizontal: .center, vertical: .bottom)
    public static let topLeading = Alignment(horizontal: .leading, vertical: .top),
        topTrailing = Alignment(horizontal: .trailing, vertical: .top)
    public static let bottomLeading = Alignment(horizontal: .leading, vertical: .bottom),
        bottomTrailing = Alignment(horizontal: .trailing, vertical: .bottom)
    public static let centerFirstTextBaseline = Alignment(horizontal: .center, vertical: .firstTextBaseline),
        leadingFirstTextBaseline = Alignment(horizontal: .leading, vertical: .firstTextBaseline)
    public static let centerLastTextBaseline = Alignment(horizontal: .center, vertical: .lastTextBaseline),
        trailingFirstTextBaseline = Alignment(horizontal: .trailing, vertical: .firstTextBaseline)
}
