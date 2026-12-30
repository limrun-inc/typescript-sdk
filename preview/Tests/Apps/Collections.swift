import SwiftUI
import UIKit

/// The same places are printed on iOS 27.2: see Specs/Platform/UIKitCollections.md.
@main
struct CollectionsApp: App {
    @State private var tab = 0
    @State private var said: [String] = []
    var body: some Scene {
        WindowGroup {
            VStack(spacing: 4) {
                Group {
                    switch tab {
                    case 0: Shown { PlacesController(say: say) }
                    case 1: Shown { ListController(say: say) }
                    case 2: Shown { CarouselController(say: say) }
                    default: Shown { TilesController() }
                    }
                }
                .id(tab)
                Text(said.joined(separator: ", ")).font(.system(size: 9))
                HStack {
                    ForEach(["Places", "List", "Cards", "Tiles"].indices, id: \.self) { i in
                        Button(["Places", "List", "Cards", "Tiles"][i]) { (tab, said) = (i, []) }
                    }
                }
            }
        }
    }
    private func say(_ word: String) { said.append(word) }
}

struct Shown: UIViewControllerRepresentable {
    let make: () -> UIViewController
    func makeUIViewController(context: Context) -> UIViewController { make() }
    func updateUIViewController(_ controller: UIViewController, context: Context) {}
}

final class Dot: UICollectionViewCell {
    override init(frame: CGRect) {
        super.init(frame: frame)
        contentView.backgroundColor = .systemTeal
    }
    required init?(coder: NSCoder) { nil }
}
final class Tag: UICollectionViewCell {
    let label = UILabel()
    override init(frame: CGRect) {
        super.init(frame: frame)
        contentView.backgroundColor = .systemYellow
        label.translatesAutoresizingMaskIntoConstraints = false
        contentView.addSubview(label)
        NSLayoutConstraint.activate([
            label.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 10),
            label.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -10),
            label.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 5),
            label.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -5),
        ])
    }
    required init?(coder: NSCoder) { nil }
}

private func sized(_ w: NSCollectionLayoutDimension, _ h: NSCollectionLayoutDimension) -> NSCollectionLayoutSize {
    NSCollectionLayoutSize(widthDimension: w, heightDimension: h)
}

/// Says where different layouts put cells.
final class PlacesController: UIViewController, UICollectionViewDataSource, UICollectionViewDelegateFlowLayout {
    private let say: (String) -> Void
    init(say: @escaping (String) -> Void) {
        self.say = say
        super.init(nibName: nil, bundle: nil)
    }
    required init?(coder: NSCoder) { nil }
    private var counts: [Int] = [], sizes: [CGSize] = []
    func numberOfSections(in view: UICollectionView) -> Int { counts.count }
    func collectionView(_ view: UICollectionView, numberOfItemsInSection s: Int) -> Int { counts[s] }
    func collectionView(_ view: UICollectionView, cellForItemAt path: IndexPath) -> UICollectionViewCell {
        let cell = view.dequeueReusableCell(withReuseIdentifier: "cell", for: path)
        (cell as? Tag)?.label.text = ["One", "Two hundred", "Three thousand", "Four", "Five hundred"][path.item % 5]
        return cell
    }
    func collectionView(
        _ view: UICollectionView, viewForSupplementaryElementOfKind kind: String, at path: IndexPath
    ) -> UICollectionReusableView {
        view.dequeueReusableSupplementaryView(ofKind: kind, withReuseIdentifier: "edge", for: path)
    }
    func collectionView(
        _ view: UICollectionView, layout: UICollectionViewLayout, sizeForItemAt path: IndexPath
    ) -> CGSize {
        sizes.isEmpty ? (layout as! UICollectionViewFlowLayout).itemSize : sizes[path.item % sizes.count]
    }

    private func place(
        _ name: String, _ layout: UICollectionViewLayout, _ counts: [Int], _ sizes: [CGSize] = [],
        _ type: UICollectionViewCell.Type = Dot.self
    ) {
        (self.counts, self.sizes) = (counts, sizes)
        let view = UICollectionView(frame: CGRect(x: 0, y: 0, width: 402, height: 700), collectionViewLayout: layout)
        view.contentInsetAdjustmentBehavior = .never
        view.register(type, forCellWithReuseIdentifier: "cell")
        for kind in [UICollectionView.elementKindSectionHeader, UICollectionView.elementKindSectionFooter] {
            view.register(UICollectionReusableView.self, forSupplementaryViewOfKind: kind, withReuseIdentifier: "edge")
        }
        (view.dataSource, view.delegate) = (self, self)
        self.view.addSubview(view)
        view.layoutIfNeeded()
        func text(_ r: CGRect) -> String {
            [r.minX, r.minY, r.width, r.height].map { "\(Int($0.rounded()))" }.joined(separator: " ")
        }
        let all = layout.layoutAttributesForElements(in: CGRect(x: 0, y: 0, width: 5000, height: 5000)) ?? []
        let sorted = all.sorted {
            ($0.indexPath, $0.representedElementKind ?? "") < ($1.indexPath, $1.representedElementKind ?? "")
        }
        say(
            "\(name) \(Int(view.contentSize.height.rounded())): "
                + sorted.map { text($0.frame) }.joined(separator: " | "))
        view.removeFromSuperview()
    }
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        place("grid", UICollectionViewFlowLayout(), [9])
        place("sizes", UICollectionViewFlowLayout(), [6], [180, 180, 300].map { CGSize(width: $0, height: $0 / 6) })

        let across = UICollectionViewFlowLayout()
        across.scrollDirection = .horizontal
        across.itemSize = CGSize(width: 100, height: 300)
        across.headerReferenceSize = CGSize(width: 25, height: 10)
        place("across", across, [3])

        let third = NSCollectionLayoutItem(layoutSize: sized(.fractionalWidth(1 / 3), .fractionalHeight(1)))
        third.contentInsets = NSDirectionalEdgeInsets(top: 2, leading: 3, bottom: 4, trailing: 5)
        let thirds = NSCollectionLayoutSection(
            group: .horizontal(layoutSize: sized(.fractionalWidth(1), .absolute(100)), subitems: [third]))
        thirds.interGroupSpacing = 6
        thirds.contentInsets = NSDirectionalEdgeInsets(top: 10, leading: 20, bottom: 30, trailing: 40)
        thirds.boundarySupplementaryItems = [
            NSCollectionLayoutBoundarySupplementaryItem(
                layoutSize: sized(.fractionalWidth(1), .absolute(44)),
                elementKind: UICollectionView.elementKindSectionHeader, alignment: .top),
            NSCollectionLayoutBoundarySupplementaryItem(
                layoutSize: sized(.fractionalWidth(0.5), .absolute(20)),
                elementKind: UICollectionView.elementKindSectionFooter, alignment: .bottomTrailing),
        ]
        place("thirds", UICollectionViewCompositionalLayout(section: thirds), [4, 1])

        let half = NSCollectionLayoutItem(layoutSize: sized(.fractionalWidth(1), .fractionalHeight(0.5)))
        let column = NSCollectionLayoutGroup.vertical(
            layoutSize: sized(.fractionalWidth(1 / 3), .fractionalHeight(1)), subitems: [half])
        let big = NSCollectionLayoutItem(layoutSize: sized(.fractionalWidth(2 / 3), .fractionalHeight(1)))
        let nested = NSCollectionLayoutGroup.horizontal(
            layoutSize: sized(.fractionalWidth(1), .absolute(200)), subitems: [big, column])
        place("nested", UICollectionViewCompositionalLayout(section: NSCollectionLayoutSection(group: nested)), [5])

        let fixed = NSCollectionLayoutItem(layoutSize: sized(.absolute(90), .absolute(50)))
        let spread = NSCollectionLayoutGroup.horizontal(
            layoutSize: sized(.fractionalWidth(1), .absolute(50)), subitems: [fixed])
        spread.interItemSpacing = .flexible(8)
        place("spread", UICollectionViewCompositionalLayout(section: NSCollectionLayoutSection(group: spread)), [5])

        let tags = NSCollectionLayoutGroup.horizontal(
            layoutSize: sized(.fractionalWidth(1), .estimated(30)),
            subitems: [NSCollectionLayoutItem(layoutSize: sized(.estimated(60), .estimated(30)))])
        tags.interItemSpacing = .fixed(8)
        place(
            "tags", UICollectionViewCompositionalLayout(section: NSCollectionLayoutSection(group: tags)), [5], [],
            Tag.self)
    }
}

/// A list with snapshots, swiping and things beside the text.
final class ListController: UIViewController, UICollectionViewDelegate {
    private let say: (String) -> Void
    init(say: @escaping (String) -> Void) {
        self.say = say
        super.init(nibName: nil, bundle: nil)
    }
    required init?(coder: NSCoder) { nil }
    private var data: UICollectionViewDiffableDataSource<String, String>!
    override func loadView() {
        var list = UICollectionLayoutListConfiguration(appearance: .insetGrouped)
        list.headerMode = .supplementary
        list.trailingSwipeActionsConfigurationProvider = { [weak self] path in
            UISwipeActionsConfiguration(actions: [
                UIContextualAction(style: .destructive, title: "Delete") { _, _, done in
                    self?.delete(path)
                    done(true)
                }
            ])
        }
        let view = UICollectionView(
            frame: .zero, collectionViewLayout: UICollectionViewCompositionalLayout.list(using: list))
        view.delegate = self
        self.view = view
        let row = UICollectionView.CellRegistration<UICollectionViewListCell, String> { cell, path, name in
            var content = cell.defaultContentConfiguration()
            content.text = name
            if name == "Ada" { content.image = UIImage(systemName: "star") }
            cell.contentConfiguration = content
            cell.accessories = name == "Bob" ? [.checkmark(), .disclosureIndicator()] : [.label(text: "\(name.count)")]
        }
        let header = UICollectionView.SupplementaryRegistration<UICollectionViewListCell>(
            elementKind: UICollectionView.elementKindSectionHeader
        ) { [weak self] cell, _, path in
            var content = cell.defaultContentConfiguration()
            content.text = self?.data.sectionIdentifier(for: path.section)
            cell.contentConfiguration = content
        }
        data = UICollectionViewDiffableDataSource(collectionView: view) { view, path, name in
            view.dequeueConfiguredReusableCell(using: row, for: path, item: name)
        }
        data.supplementaryViewProvider = { view, _, path in
            view.dequeueConfiguredReusableSupplementary(using: header, for: path)
        }
        var all = NSDiffableDataSourceSnapshot<String, String>()
        all.appendSections(["People", "Numbers"])
        all.appendItems(["Ada", "Bob", "Cid"], toSection: "People")
        all.appendItems((1...30).map { "Number \($0)" }, toSection: "Numbers")
        data.apply(all, animatingDifferences: false)
    }
    private func delete(_ path: IndexPath) {
        guard let name = data.itemIdentifier(for: path) else { return }
        say("gone \(name)")
        var all = data.snapshot()
        all.deleteItems([name])
        data.apply(all)
    }
    func collectionView(_ view: UICollectionView, shouldHighlightItemAt path: IndexPath) -> Bool {
        say("may \(path.item)")
        return data.itemIdentifier(for: path) != "Cid"
    }
    func collectionView(_ view: UICollectionView, didHighlightItemAt path: IndexPath) { say("lit \(path.item)") }
    func collectionView(_ view: UICollectionView, didUnhighlightItemAt path: IndexPath) { say("unlit \(path.item)") }
    func collectionView(_ view: UICollectionView, didDeselectItemAt path: IndexPath) { say("not \(path.item)") }
    func collectionView(_ view: UICollectionView, didSelectItemAt path: IndexPath) { say("did \(path.item)") }
}

/// Cards that come to rest in the middle, over cells in columns.
final class CarouselController: UICollectionViewController {
    private let say: (String) -> Void
    init(say: @escaping (String) -> Void) {
        self.say = say
        let layout = UICollectionViewCompositionalLayout { index, room in
            let whole = NSCollectionLayoutItem(layoutSize: sized(.fractionalWidth(1), .fractionalHeight(1)))
            if index == 0 {
                let section = NSCollectionLayoutSection(
                    group: .horizontal(layoutSize: sized(.fractionalWidth(0.8), .absolute(200)), subitems: [whole]))
                section.interGroupSpacing = 12
                section.orthogonalScrollingBehavior = .groupPagingCentered
                section.visibleItemsInvalidationHandler = { items, offset, room in
                    for item in items {
                        let away = abs(item.center.x - offset.x - room.container.contentSize.width / 2) / 402
                        item.transform = CGAffineTransform(scaleX: 1 - away / 5, y: 1 - away / 5)
                    }
                }
                return section
            }
            let row = NSCollectionLayoutGroup.horizontal(
                layoutSize: sized(.fractionalWidth(1), .absolute(80)), subitem: whole, count: 3)
            row.interItemSpacing = .fixed(8)
            let section = NSCollectionLayoutSection(group: row)
            (section.interGroupSpacing, section.contentInsets) = (
                8, NSDirectionalEdgeInsets(top: 20, leading: 16, bottom: 0, trailing: 16)
            )
            return section
        }
        super.init(collectionViewLayout: layout)
    }
    required init?(coder: NSCoder) { nil }
    override func viewDidLoad() {
        super.viewDidLoad()
        collectionView.register(UICollectionViewCell.self, forCellWithReuseIdentifier: "card")
    }
    override func numberOfSections(in view: UICollectionView) -> Int { 2 }
    override func collectionView(_ view: UICollectionView, numberOfItemsInSection s: Int) -> Int { s == 0 ? 6 : 40 }
    override func collectionView(_ view: UICollectionView, cellForItemAt path: IndexPath) -> UICollectionViewCell {
        let cell = view.dequeueReusableCell(withReuseIdentifier: "card", for: path)
        cell.contentConfiguration = UIHostingConfiguration {
            Text(path.section == 0 ? "Card \(path.item)" : "Cell \(path.item)")
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(path.section == 0 ? Color.orange : Color.mint, in: .rect(cornerRadius: 16))
        }
        .margins(.all, 0)
        return cell
    }
    override func collectionView(_ view: UICollectionView, didSelectItemAt path: IndexPath) {
        say("\(path.section).\(path.item)")
    }
}

/// An app's own layout: tiles in the shortest of two columns.
final class TilesLayout: UICollectionViewLayout {
    private var places: [UICollectionViewLayoutAttributes] = [], height: CGFloat = 0
    override func prepare() {
        super.prepare()
        guard let view = collectionView else { return }
        let wide = (view.bounds.width - 30) / 2
        var ends: [CGFloat] = [10, 10]
        places = (0..<view.numberOfItems(inSection: 0)).map { i in
            let column = ends[0] <= ends[1] ? 0 : 1
            let place = UICollectionViewLayoutAttributes(forCellWith: IndexPath(item: i, section: 0))
            place.frame = CGRect(
                x: 10 + CGFloat(column) * (wide + 10), y: ends[column], width: wide, height: CGFloat(80 + i * 37 % 90))
            ends[column] = place.frame.maxY + 10
            return place
        }
        height = ends.max() ?? 0
    }
    override var collectionViewContentSize: CGSize { CGSize(width: collectionView?.bounds.width ?? 0, height: height) }
    override func layoutAttributesForElements(in rect: CGRect) -> [UICollectionViewLayoutAttributes]? {
        places.filter { $0.frame.intersects(rect) }
    }
    override func layoutAttributesForItem(at path: IndexPath) -> UICollectionViewLayoutAttributes? { places[path.item] }
}
final class TilesController: UIViewController, UICollectionViewDataSource {
    private var names = (0..<50).map { "Tile \($0)" }
    override func loadView() {
        let view = UICollectionView(frame: .zero, collectionViewLayout: TilesLayout())
        view.register(Tag.self, forCellWithReuseIdentifier: "tile")
        view.dataSource = self
        self.view = view
    }
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [self] in
            guard let view = view as? UICollectionView else { return }
            view.performBatchUpdates {
                names.remove(at: 1)
                names.insert("New", at: 0)
                view.deleteItems(at: [IndexPath(item: 1, section: 0)])
                view.insertItems(at: [IndexPath(item: 0, section: 0)])
            }
        }
    }
    func collectionView(_ view: UICollectionView, numberOfItemsInSection s: Int) -> Int { names.count }
    func collectionView(_ view: UICollectionView, cellForItemAt path: IndexPath) -> UICollectionViewCell {
        let cell = view.dequeueReusableCell(withReuseIdentifier: "tile", for: path) as! Tag
        cell.label.text = names[path.item]
        return cell
    }
}
