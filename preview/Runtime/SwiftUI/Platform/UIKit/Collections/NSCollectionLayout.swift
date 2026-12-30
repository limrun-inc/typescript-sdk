// What a compositional layout is made of. CompositionalSolver.swift works out the places.

@MainActor @preconcurrency public final class NSCollectionLayoutDimension: NSObject {
    enum Kind { case ofWidth, ofHeight, points, guess }
    let kind: Kind
    public let dimension: CGFloat
    private init(_ kind: Kind, _ dimension: CGFloat) {
        (self.kind, self.dimension) = (kind, dimension)
        super.init()
    }
    public static func fractionalWidth(_ x: CGFloat) -> Self { Self(.ofWidth, x) }
    public static func fractionalHeight(_ x: CGFloat) -> Self { Self(.ofHeight, x) }
    public static func absolute(_ x: CGFloat) -> Self { Self(.points, x) }
    public static func estimated(_ x: CGFloat) -> Self { Self(.guess, x) }
    public var isFractionalWidth: Bool { kind == .ofWidth }
    public var isFractionalHeight: Bool { kind == .ofHeight }
    public var isAbsolute: Bool { kind == .points }
    public var isEstimated: Bool { kind == .guess }
    func length(in room: CGSize) -> CGFloat {
        guard kind == .ofWidth || kind == .ofHeight else { return dimension }
        // Whole pixels, so that a row of them never needs more than there is.
        return ((kind == .ofWidth ? room.width : room.height) * dimension * 3 + 0.01).rounded(.down) / 3
    }
}
@MainActor @preconcurrency public final class NSCollectionLayoutSize: NSObject {
    public let widthDimension: NSCollectionLayoutDimension, heightDimension: NSCollectionLayoutDimension
    public init(widthDimension: NSCollectionLayoutDimension, heightDimension: NSCollectionLayoutDimension) {
        (self.widthDimension, self.heightDimension) = (widthDimension, heightDimension)
        super.init()
    }
    func size(in room: CGSize) -> CGSize {
        CGSize(width: widthDimension.length(in: room), height: heightDimension.length(in: room))
    }
}
@MainActor @preconcurrency public final class NSCollectionLayoutSpacing: NSObject {
    public let spacing: CGFloat, isFlexible: Bool
    private init(_ spacing: CGFloat, _ isFlexible: Bool) {
        (self.spacing, self.isFlexible) = (spacing, isFlexible)
        super.init()
    }
    public static func fixed(_ x: CGFloat) -> Self { Self(x, false) }
    public static func flexible(_ x: CGFloat) -> Self { Self(x, true) }
    public var isFixed: Bool { !isFlexible }
}
@MainActor @preconcurrency public final class NSCollectionLayoutEdgeSpacing: NSObject {
    public let leading: NSCollectionLayoutSpacing?, top: NSCollectionLayoutSpacing?,
        trailing: NSCollectionLayoutSpacing?, bottom: NSCollectionLayoutSpacing?
    public init(
        leading: NSCollectionLayoutSpacing?, top: NSCollectionLayoutSpacing?, trailing: NSCollectionLayoutSpacing?,
        bottom: NSCollectionLayoutSpacing?
    ) {
        (self.leading, self.top, self.trailing, self.bottom) = (leading, top, trailing, bottom)
        super.init()
    }
}
@MainActor @preconcurrency public final class NSCollectionLayoutAnchor: NSObject {
    public let edges: NSDirectionalRectEdge, offset: CGPoint, isFractionalOffset: Bool
    private init(_ edges: NSDirectionalRectEdge, _ offset: CGPoint, _ isFractional: Bool) {
        (self.edges, self.offset, isFractionalOffset) = (edges, offset, isFractional)
        super.init()
    }
    public convenience init(edges: NSDirectionalRectEdge) { self.init(edges, .zero, false) }
    public convenience init(edges: NSDirectionalRectEdge, absoluteOffset: CGPoint) {
        self.init(edges, absoluteOffset, false)
    }
    public convenience init(edges: NSDirectionalRectEdge, fractionalOffset: CGPoint) {
        self.init(edges, fractionalOffset, true)
    }
    /// The point of a box of this size.
    func point(_ size: CGSize) -> CGPoint {
        func along(_ low: Bool, _ high: Bool, _ length: CGFloat) -> CGFloat { low ? 0 : high ? length : length / 2 }
        return CGPoint(
            x: along(edges.contains(.leading), edges.contains(.trailing), size.width),
            y: along(edges.contains(.top), edges.contains(.bottom), size.height))
    }
    func shift(_ size: CGSize) -> CGPoint {
        isFractionalOffset ? CGPoint(x: offset.x * size.width, y: offset.y * size.height) : offset
    }
}

@MainActor @preconcurrency open class NSCollectionLayoutItem: NSObject {
    public let layoutSize: NSCollectionLayoutSize, supplementaryItems: [NSCollectionLayoutSupplementaryItem]
    open var contentInsets = NSDirectionalEdgeInsets.zero, edgeSpacing: NSCollectionLayoutEdgeSpacing?
    public init(layoutSize: NSCollectionLayoutSize, supplementaryItems: [NSCollectionLayoutSupplementaryItem]) {
        (self.layoutSize, self.supplementaryItems) = (layoutSize, supplementaryItems)
        super.init()
    }
    public convenience init(layoutSize: NSCollectionLayoutSize) {
        self.init(layoutSize: layoutSize, supplementaryItems: [])
    }
}
@MainActor @preconcurrency public final class NSCollectionLayoutGroupCustomItem: NSObject {
    public let frame: CGRect, zIndex: Int
    public init(frame: CGRect, zIndex: Int = 0) {
        (self.frame, self.zIndex) = (frame, zIndex)
        super.init()
    }
}
public typealias NSCollectionLayoutGroupCustomItemProvider = (any NSCollectionLayoutEnvironment) ->
    [NSCollectionLayoutGroupCustomItem]
@MainActor @preconcurrency open class NSCollectionLayoutGroup: NSCollectionLayoutItem {
    enum Way { case across, down, custom(NSCollectionLayoutGroupCustomItemProvider) }
    let way: Way
    public let subitems: [NSCollectionLayoutItem]
    /// How many times the only subitem is there, and whether it shares the length of the group.
    let count: Int?, isShared: Bool
    open var interItemSpacing: NSCollectionLayoutSpacing?
    init(
        _ size: NSCollectionLayoutSize, _ way: Way, _ subitems: [NSCollectionLayoutItem], _ count: Int?,
        _ isShared: Bool
    ) {
        (self.way, self.subitems, self.count, self.isShared) = (way, subitems, count, isShared)
        super.init(layoutSize: size, supplementaryItems: [])
    }
    open class func horizontal(
        layoutSize: NSCollectionLayoutSize, subitems: [NSCollectionLayoutItem]
    ) -> NSCollectionLayoutGroup { NSCollectionLayoutGroup(layoutSize, .across, subitems, nil, false) }
    open class func vertical(
        layoutSize: NSCollectionLayoutSize, subitems: [NSCollectionLayoutItem]
    ) -> NSCollectionLayoutGroup { NSCollectionLayoutGroup(layoutSize, .down, subitems, nil, false) }
    open class func horizontal(
        layoutSize: NSCollectionLayoutSize, subitem: NSCollectionLayoutItem, count: Int
    ) -> NSCollectionLayoutGroup { NSCollectionLayoutGroup(layoutSize, .across, [subitem], count, true) }
    open class func vertical(
        layoutSize: NSCollectionLayoutSize, subitem: NSCollectionLayoutItem, count: Int
    ) -> NSCollectionLayoutGroup { NSCollectionLayoutGroup(layoutSize, .down, [subitem], count, true) }
    open class func horizontal(
        layoutSize: NSCollectionLayoutSize, repeatingSubitem: NSCollectionLayoutItem, count: Int
    ) -> NSCollectionLayoutGroup { NSCollectionLayoutGroup(layoutSize, .across, [repeatingSubitem], count, false) }
    open class func vertical(
        layoutSize: NSCollectionLayoutSize, repeatingSubitem: NSCollectionLayoutItem, count: Int
    ) -> NSCollectionLayoutGroup { NSCollectionLayoutGroup(layoutSize, .down, [repeatingSubitem], count, false) }
    open class func custom(
        layoutSize: NSCollectionLayoutSize, itemProvider: @escaping NSCollectionLayoutGroupCustomItemProvider
    ) -> NSCollectionLayoutGroup { NSCollectionLayoutGroup(layoutSize, .custom(itemProvider), [], nil, false) }
}
/// A view beside a cell, such as a badge.
@MainActor @preconcurrency open class NSCollectionLayoutSupplementaryItem: NSCollectionLayoutItem {
    public let elementKind: String, containerAnchor: NSCollectionLayoutAnchor, itemAnchor: NSCollectionLayoutAnchor?
    open var zIndex = 1
    public init(
        layoutSize: NSCollectionLayoutSize, elementKind: String, containerAnchor: NSCollectionLayoutAnchor,
        itemAnchor: NSCollectionLayoutAnchor? = nil
    ) {
        (self.elementKind, self.containerAnchor, self.itemAnchor) = (elementKind, containerAnchor, itemAnchor)
        super.init(layoutSize: layoutSize, supplementaryItems: [])
    }
}
/// A header, a footer or another view at an edge of a section.
@MainActor @preconcurrency open class NSCollectionLayoutBoundarySupplementaryItem: NSCollectionLayoutSupplementaryItem {
    public let alignment: NSRectAlignment, offset: CGPoint
    open var extendsBoundary = true, pinToVisibleBounds = false
    public init(
        layoutSize: NSCollectionLayoutSize, elementKind: String, alignment: NSRectAlignment,
        absoluteOffset: CGPoint = .zero
    ) {
        (self.alignment, offset) = (alignment, absoluteOffset)
        super.init(
            layoutSize: layoutSize, elementKind: elementKind, containerAnchor: NSCollectionLayoutAnchor(edges: []))
    }
}
/// A view behind a section.
@MainActor @preconcurrency open class NSCollectionLayoutDecorationItem: NSCollectionLayoutItem {
    public let elementKind: String
    open var zIndex = 0
    private init(_ kind: String) {
        elementKind = kind
        let whole = NSCollectionLayoutSize(widthDimension: .fractionalWidth(1), heightDimension: .fractionalHeight(1))
        super.init(layoutSize: whole, supplementaryItems: [])
    }
    open class func background(elementKind: String) -> NSCollectionLayoutDecorationItem {
        NSCollectionLayoutDecorationItem(elementKind)
    }
}
public enum UICollectionLayoutSectionOrthogonalScrollingBehavior: Int, Sendable {
    case none, continuous, continuousGroupLeadingBoundary, paging, groupPaging, groupPagingCentered
}
public enum UIContentInsetsReference: Int, Sendable { case automatic, none, safeArea, layoutMargins, readableContent }

/// A view on the screen, for effects while it scrolls.
@MainActor @preconcurrency public protocol NSCollectionLayoutVisibleItem: AnyObject {
    var alpha: CGFloat { get set }
    var zIndex: Int { get set }
    var isHidden: Bool { get set }
    var center: CGPoint { get set }
    var bounds: CGRect { get }
    var transform: CGAffineTransform { get set }
    var transform3D: CATransform3D { get set }
    var frame: CGRect { get }
    var indexPath: IndexPath { get }
    var representedElementCategory: UICollectionView.ElementCategory { get }
    var representedElementKind: String? { get }
}
extension UICollectionViewLayoutAttributes: NSCollectionLayoutVisibleItem {}
public typealias NSCollectionLayoutSectionVisibleItemsInvalidationHandler = (
    [any NSCollectionLayoutVisibleItem], CGPoint, any NSCollectionLayoutEnvironment
) -> Void

@MainActor @preconcurrency open class NSCollectionLayoutSection: NSObject {
    let group: NSCollectionLayoutGroup
    var list: UICollectionLayoutListConfiguration?
    public init(group: NSCollectionLayoutGroup) {
        self.group = group
        super.init()
    }
    open var contentInsets = NSDirectionalEdgeInsets.zero, interGroupSpacing: CGFloat = 0
    open var contentInsetsReference = UIContentInsetsReference.automatic
    open var supplementaryContentInsetsReference = UIContentInsetsReference.automatic
    open var supplementariesFollowContentInsets = true
    open var orthogonalScrollingBehavior = UICollectionLayoutSectionOrthogonalScrollingBehavior.none
    open var boundarySupplementaryItems: [NSCollectionLayoutBoundarySupplementaryItem] = []
    open var decorationItems: [NSCollectionLayoutDecorationItem] = []
    open var visibleItemsInvalidationHandler: NSCollectionLayoutSectionVisibleItemsInvalidationHandler?

    /// Rows as high as what is in them. Specs/Platform/UIKitCollections.md has the measurements.
    open class func list(
        using list: UICollectionLayoutListConfiguration, layoutEnvironment: any NSCollectionLayoutEnvironment
    ) -> NSCollectionLayoutSection {
        let row = NSCollectionLayoutSize(widthDimension: .fractionalWidth(1), heightDimension: .estimated(52))
        let section = NSCollectionLayoutSection(
            group: .vertical(layoutSize: row, subitems: [NSCollectionLayoutItem(layoutSize: row)]))
        section.list = list
        let outer = list.outer
        let isHeader = list.headerMode == .supplementary
        let isFooter = list.footerMode == .supplementary
        section.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: outer, bottom: 0, trailing: outer)
        func edge(_ kind: String, _ alignment: NSRectAlignment, _ guess: CGFloat) {
            let size = NSCollectionLayoutSize(widthDimension: .fractionalWidth(1), heightDimension: .estimated(guess))
            let item = NSCollectionLayoutBoundarySupplementaryItem(
                layoutSize: size, elementKind: kind, alignment: alignment)
            item.pinToVisibleBounds = list.appearance == .plain
            section.boundarySupplementaryItems.append(item)
        }
        if isHeader { edge(UICollectionView.elementKindSectionHeader, .top, list.style == .plain ? 28 : 17.7) }
        if isFooter { edge(UICollectionView.elementKindSectionFooter, .bottom, list.style == .plain ? 28 : 17.7) }
        return section
    }
}

/// How rows of a list in a collection look.
@MainActor @preconcurrency public struct UICollectionLayoutListConfiguration {
    public enum Appearance: Int, Sendable { case plain, grouped, insetGrouped, sidebar, sidebarPlain }
    public enum HeaderMode: Int, Sendable { case none, supplementary, firstItemInSection }
    public enum FooterMode: Int, Sendable { case none, supplementary }
    public typealias SwipeActionsConfigurationProvider = (IndexPath) -> UISwipeActionsConfiguration?
    public let appearance: Appearance
    public init(appearance: Appearance) { self.appearance = appearance }
    public var showsSeparators = true, backgroundColor: UIColor?
    public var separatorConfiguration = UIListSeparatorConfiguration(listAppearance: .plain)
    public var itemSeparatorHandler: ((IndexPath, UIListSeparatorConfiguration) -> UIListSeparatorConfiguration)?
    public var headerMode = HeaderMode.none, footerMode = FooterMode.none
    public var headerTopPadding: CGFloat?
    public var leadingSwipeActionsConfigurationProvider: SwipeActionsConfigurationProvider?
    public var trailingSwipeActionsConfigurationProvider: SwipeActionsConfigurationProvider?

    var outer: CGFloat { appearance == .plain || appearance == .grouped ? 0 : 16 }
    var isSidebar: Bool { appearance == .sidebar || appearance == .sidebarPlain }
    /// The table that looks the same.
    var style: UITableView.Style {
        appearance == .plain || appearance == .sidebarPlain ? .plain : appearance == .grouped ? .grouped : .insetGrouped
    }
    var ground: UIColor {
        backgroundColor ?? (style == .plain || isSidebar ? .systemBackground : .systemGroupedBackground)
    }
    /// What is above and below a section where it has no header or footer, or in plain lists above its header.
    func space(isFirst: Bool, isLast: Bool) -> (top: CGFloat, bottom: CGFloat) {
        if style == .plain {
            return (headerMode == .supplementary ? headerTopPadding ?? 22 : 0, 0)
        }
        if isSidebar { return (0, footerMode == .none ? 10 : 0) }
        let top = headerMode == .supplementary ? 0 : headerTopPadding ?? (isFirst && headerMode == .none ? 35 : 17.7)
        return (top, footerMode == .supplementary ? 0 : isLast ? 20 : 17.3)
    }
}
@MainActor @preconcurrency public struct UIListSeparatorConfiguration {
    public enum Visibility: Int, Sendable { case automatic, visible, hidden }
    public static let automaticInsets = NSDirectionalEdgeInsets(top: -1, leading: -1, bottom: -1, trailing: -1)
    public var topSeparatorVisibility = Visibility.automatic, bottomSeparatorVisibility = Visibility.automatic
    public var topSeparatorInsets = automaticInsets, bottomSeparatorInsets = automaticInsets
    public var color: UIColor = UIColor(.rowSeparator), multipleSelectionColor: UIColor = UIColor(.rowSeparator)
    public init(listAppearance: UICollectionLayoutListConfiguration.Appearance) {}
}

@MainActor @preconcurrency public protocol NSCollectionLayoutContainer: AnyObject {
    var contentSize: CGSize { get }
    var effectiveContentSize: CGSize { get }
    var contentInsets: NSDirectionalEdgeInsets { get }
    var effectiveContentInsets: NSDirectionalEdgeInsets { get }
}
@MainActor @preconcurrency public protocol NSCollectionLayoutEnvironment: AnyObject {
    var container: any NSCollectionLayoutContainer { get }
    var traitCollection: UITraitCollection { get }
}
final class LayoutRoom: NSCollectionLayoutContainer, NSCollectionLayoutEnvironment {
    let contentSize: CGSize, traitCollection: UITraitCollection
    init(_ size: CGSize, _ traits: UITraitCollection) { (contentSize, traitCollection) = (size, traits) }
    var effectiveContentSize: CGSize { contentSize }
    var contentInsets: NSDirectionalEdgeInsets { .zero }
    var effectiveContentInsets: NSDirectionalEdgeInsets { .zero }
    var container: any NSCollectionLayoutContainer { self }
}
