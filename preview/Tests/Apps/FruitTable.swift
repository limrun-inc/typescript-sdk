import SwiftUI
import UIKit

/// A table with a large title, a search, menus and bars, beside SwiftUI's own screens in a navigation controller.
@main struct FruitTableApp: App {
    var body: some Scene { WindowGroup { Tabs().ignoresSafeArea() } }
}

struct Tabs: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> UITabBarController {
        let fruits = UINavigationController(rootViewController: Fruits())
        fruits.navigationBar.prefersLargeTitles = true
        fruits.tabBarItem = UITabBarItem(title: "Table", image: UIImage(systemName: "leaf"), tag: 0)
        let hosted = UIHostingController(rootView: Hosted())
        hosted.tabBarItem = UITabBarItem(title: "Hosted", image: UIImage(systemName: "star"), tag: 1)
        let tabs = UITabBarController()
        tabs.viewControllers = [fruits, UINavigationController(rootViewController: hosted)]
        return tabs
    }
    func updateUIViewController(_ controller: UITabBarController, context: Context) {}
}

struct Hosted: View {
    @State private var n = 0
    var body: some View {
        List {
            Text("Count \(n)")
            NavigationLink("Deeper") { Text("Far down").navigationTitle("Deep") }
        }
        .navigationTitle("SwiftUI title")
        .toolbar { Button("Plus", systemImage: "plus") { n += 1 } }
        // With one overload too many of `background`, the compiler gives up on such a chain.
        .background { Color.clear }
        .onChange(of: n) { print(n) }
        .onChange(of: n) { print(n) }
        .onChange(of: n) { print(n) }
        .onChange(of: n) { print(n) }
        .onChange(of: n) { print(n) }
        .onChange(of: n) { print(n) }
        .onChange(of: n) { print(n) }
        .onChange(of: n) { print(n) }
        .onChange(of: n) { print(n) }
        .onChange(of: n) { print(n) }
        .onChange(of: n) { print(n) }
        .onChange(of: n) { print(n) }
    }
}

final class Fruits: UITableViewController, UISearchResultsUpdating {
    private let all = (1...40).map { "Fruit \($0)" }
    private lazy var found = all

    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Fruits"
        tableView.register(UITableViewCell.self, forCellReuseIdentifier: "row")
        let search = UISearchController(searchResultsController: nil)
        search.searchResultsUpdater = self
        search.searchBar.placeholder = "Find fruits"
        navigationItem.searchController = search
        navigationItem.leftBarButtonItem = editButtonItem
        let menu = UIMenu(children: [
            UIAction(title: "First", image: UIImage(systemName: "star")) { [weak self] _ in self?.title = "Chosen" },
            UIAction(title: "Remove", attributes: .destructive) { _ in },
        ])
        navigationItem.rightBarButtonItems = [
            UIBarButtonItem(
                systemItem: .add, primaryAction: UIAction { [weak self] _ in self?.add() },
                menu: UIMenu(children: [UIAction(title: "Basket") { [weak self] _ in self?.title = "Held" }])),
            UIBarButtonItem(title: "More", image: UIImage(systemName: "ellipsis.circle"), menu: menu),
        ]
    }
    private func add() { present(UINavigationController(rootViewController: Form()), animated: true) }

    func updateSearchResults(for search: UISearchController) {
        let text = search.searchBar.text ?? ""
        found = text.isEmpty ? all : all.filter { $0.contains(text) }
        tableView.reloadData()
    }
    override func tableView(_ table: UITableView, numberOfRowsInSection section: Int) -> Int { found.count }
    override func tableView(_ table: UITableView, cellForRowAt path: IndexPath) -> UITableViewCell {
        let cell = table.dequeueReusableCell(withIdentifier: "row", for: path)
        var content = cell.defaultContentConfiguration()
        content.text = found[path.row]
        cell.contentConfiguration = content
        return cell
    }
    override func tableView(_ table: UITableView, didSelectRowAt path: IndexPath) {
        let detail = Detail()
        detail.navigationItem.title = "About \(found[path.row])"
        detail.hidesBottomBarWhenPushed = true
        navigationController?.pushViewController(detail, animated: true)
    }
}

final class Detail: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        navigationItem.largeTitleDisplayMode = .never
    }
}

final class Form: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        title = "New fruit"
        view.backgroundColor = .systemGroupedBackground
        navigationItem.rightBarButtonItem = UIBarButtonItem(
            barButtonSystemItem: .done, target: self, action: #selector(close))
    }
    @objc private func close() { dismiss(animated: true) }
}
