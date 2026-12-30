import SwiftUI
import UIKit

/// Tables that a person selects, swipes and edits, one with a data source of its own and one with snapshots. Says what
/// the table asks and tells. See Specs/Platform/UIKitTables.md.
@main struct TableChangesApp: App {
    @State private var said: [String] = []
    @State private var names = Names()
    @State private var snapshots = Snapshots()
    @State private var hasSnapshots = false
    var body: some Scene {
        WindowGroup {
            VStack(spacing: 0) {
                Group {
                    if hasSnapshots { Shown(controller: snapshots) } else { Shown(controller: names) }
                }
                .ignoresSafeArea()
                HStack {
                    Button("Clear") { said = [] }
                    Button("Add") { names.add() }
                    Button("Edit") { names.tableView.setEditing(!names.tableView.isEditing, animated: true) }
                    Button("Snapshots") { hasSnapshots = true }
                    Button("Mix") { snapshots.show([4, 5, 1, 3], animated: true) }
                }
                Text(said.joined(separator: ", ")).font(.caption2).frame(height: 60)
            }
            .onAppear { names.say = { said.append($0) } }
        }
    }
}

struct Shown: UIViewControllerRepresentable {
    let controller: UIViewController
    func makeUIViewController(context: Context) -> UIViewController { controller }
    func updateUIViewController(_ controller: UIViewController, context: Context) {}
}

final class Names: UITableViewController {
    var say: (String) -> Void = { _ in }
    private var names = [["Ada", "Bob", "Cid"], (1...30).map { "Name \($0)" }]

    override func viewDidLoad() {
        super.viewDidLoad()
        tableView.register(NameCell.self, forCellReuseIdentifier: "name")
    }
    /// A new first row, and one row less in the second section.
    func add() {
        tableView.performBatchUpdates {
            names[0].insert("New", at: 0)
            names[1].removeFirst()
            tableView.insertRows(at: [IndexPath(row: 0, section: 0)], with: .automatic)
            tableView.deleteRows(at: [IndexPath(row: 0, section: 1)], with: .automatic)
        }
    }

    override func numberOfSections(in tableView: UITableView) -> Int { names.count }
    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        names[section].count
    }
    override func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String? {
        ["First", "Second"][section]
    }
    override func tableView(_ tableView: UITableView, cellForRowAt path: IndexPath) -> UITableViewCell {
        let cell = tableView.dequeueReusableCell(withIdentifier: "name", for: path)
        cell.textLabel?.text = names[path.section][path.row]
        (cell as? NameCell)?.say = path == IndexPath(row: 1, section: 0) ? { [weak self] in self?.say($0) } : nil
        return cell
    }
    override func tableView(_ tableView: UITableView, shouldHighlightRowAt path: IndexPath) -> Bool {
        say("may \(path.row)")
        return path.row != 2
    }
    override func tableView(_ tableView: UITableView, willSelectRowAt path: IndexPath) -> IndexPath? {
        say("will \(path.row)")
        return path
    }
    override func tableView(_ tableView: UITableView, didSelectRowAt path: IndexPath) { say("did \(path.row)") }
    override func tableView(_ tableView: UITableView, didDeselectRowAt path: IndexPath) { say("not \(path.row)") }
    override func tableView(
        _ tableView: UITableView, commit style: UITableViewCell.EditingStyle, forRowAt path: IndexPath
    ) {
        guard style == .delete else { return }
        names[path.section].remove(at: path.row)
        tableView.deleteRows(at: [path], with: .automatic)
        say("deleted \(path.row)")
    }
    override func tableView(
        _ tableView: UITableView, leadingSwipeActionsConfigurationForRowAt path: IndexPath
    ) -> UISwipeActionsConfiguration? {
        UISwipeActionsConfiguration(actions: [
            UIContextualAction(style: .normal, title: "Pin") { [weak self] _, _, done in
                self?.say("pinned \(path.row)")
                done(true)
            }
        ])
    }
}

final class NameCell: UITableViewCell {
    var say: ((String) -> Void)?
    override func setHighlighted(_ highlighted: Bool, animated: Bool) {
        if highlighted != isHighlighted { say?(highlighted ? "lit" : "unlit") }
        super.setHighlighted(highlighted, animated: animated)
    }
    override func setSelected(_ selected: Bool, animated: Bool) {
        if selected != isSelected { say?(selected ? "selected" : "unselected") }
        super.setSelected(selected, animated: animated)
    }
}

final class Snapshots: UIViewController {
    private let table = UITableView(frame: .zero, style: .insetGrouped)
    private var source: UITableViewDiffableDataSource<String, Int>!

    override func viewDidLoad() {
        super.viewDidLoad()
        view.addSubview(table)
        table.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            table.topAnchor.constraint(equalTo: view.topAnchor),
            table.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            table.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            table.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])
        table.register(UITableViewCell.self, forCellReuseIdentifier: "number")
        source = UITableViewDiffableDataSource(tableView: table) { table, path, number in
            let cell = table.dequeueReusableCell(withIdentifier: "number", for: path)
            var content = cell.defaultContentConfiguration()
            content.text = "Number \(number)"
            cell.contentConfiguration = content
            return cell
        }
        show([1, 2, 3, 4], animated: false)
    }
    func show(_ numbers: [Int], animated: Bool) {
        var new = NSDiffableDataSourceSnapshot<String, Int>()
        new.appendSections(["all"])
        new.appendItems(numbers)
        source.apply(new, animatingDifferences: animated)
    }
}
