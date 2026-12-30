extension UICollectionView {
    /// Makes cells of one class and fills them.
    @MainActor @preconcurrency public struct CellRegistration<Cell: UICollectionViewCell, Item> {
        public typealias Handler = (Cell, IndexPath, Item) -> Void
        let handler: Handler
        fileprivate let id = UUID().uuidString
        public init(handler: @escaping Handler) { self.handler = handler }
    }
    /// The same for headers, footers and other views beside cells.
    @MainActor @preconcurrency public struct SupplementaryRegistration<Supplementary: UICollectionReusableView> {
        public typealias Handler = (Supplementary, String, IndexPath) -> Void
        let kind: String, handler: Handler
        fileprivate let id = UUID().uuidString
        public init(elementKind: String, handler: @escaping Handler) { (kind, self.handler) = (elementKind, handler) }
    }
    public func dequeueConfiguredReusableCell<Cell, Item>(
        using registration: CellRegistration<Cell, Item>, for path: IndexPath, item: Item?
    ) -> Cell {
        let cell = view(Cell.self, registration.id, nil, path)
        if let item { registration.handler(cell, path, item) }
        return cell
    }
    public func dequeueConfiguredReusableSupplementary<Supplementary>(
        using registration: SupplementaryRegistration<Supplementary>, for path: IndexPath
    ) -> Supplementary {
        let view = view(Supplementary.self, registration.id, registration.kind, path)
        registration.handler(view, registration.kind, path)
        return view
    }
}

/// Fills a collection from snapshots.
@MainActor @preconcurrency
open class UICollectionViewDiffableDataSource<
    SectionIdentifierType: Hashable, ItemIdentifierType: Hashable
>: _DiffableDataSource<SectionIdentifierType, ItemIdentifierType>, UICollectionViewDataSource {
    public typealias CellProvider = (UICollectionView, IndexPath, ItemIdentifierType) -> UICollectionViewCell?
    public typealias SupplementaryViewProvider = (UICollectionView, String, IndexPath) -> UICollectionReusableView?
    private let provider: CellProvider
    open var supplementaryViewProvider: SupplementaryViewProvider?
    public init(collectionView: UICollectionView, cellProvider: @escaping CellProvider) {
        provider = cellProvider
        super.init(collectionView)
        collectionView.dataSource = self
    }
    open func numberOfSections(in collectionView: UICollectionView) -> Int { now.numberOfSections }
    open func collectionView(_ collectionView: UICollectionView, numberOfItemsInSection section: Int) -> Int {
        sectionIdentifier(for: section).map(now.numberOfItems(inSection:)) ?? 0
    }
    open func collectionView(_ collectionView: UICollectionView, cellForItemAt path: IndexPath) -> UICollectionViewCell
    {
        itemIdentifier(for: path).flatMap { provider(collectionView, path, $0) } ?? UICollectionViewCell()
    }
    open func collectionView(
        _ collectionView: UICollectionView, viewForSupplementaryElementOfKind kind: String, at path: IndexPath
    ) -> UICollectionReusableView {
        supplementaryViewProvider?(collectionView, kind, path) ?? UICollectionReusableView()
    }
    open func collectionView(_ collectionView: UICollectionView, canMoveItemAt indexPath: IndexPath) -> Bool { false }
    open func collectionView(
        _ collectionView: UICollectionView, moveItemAt source: IndexPath, to destination: IndexPath
    ) {}
}
