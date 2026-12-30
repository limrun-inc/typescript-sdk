import SwiftUI
import UIKit

/// A table with every kind of cell, which says where things are. See Specs/Platform/UIKitTables.md.
@main struct TablesApp: App {
    @State private var style = 0
    @State private var said = ""
    var body: some Scene {
        WindowGroup {
            VStack(spacing: 0) {
                TableOfAll(style: style) { said = $0 }.id(style).ignoresSafeArea()
                Button("Next") { style += 1 }
                Text(said).font(.system(size: 7))
            }
        }
    }
}

struct TableOfAll: UIViewControllerRepresentable {
    let style: Int
    let say: (String) -> Void
    func makeUIViewController(context: Context) -> AllCells {
        AllCells(style: UITableView.Style(rawValue: style % 3)!, say: say)
    }
    func updateUIViewController(_ controller: AllCells, context: Context) {}
}

final class AllCells: UITableViewController {
    private let say: (String) -> Void
    init(style: UITableView.Style, say: @escaping (String) -> Void) {
        self.say = say
        super.init(style: style)
    }
    required init?(coder: NSCoder) { nil }

    override func viewDidLoad() {
        super.viewDidLoad()
        tableView.register(OwnCell.self, forCellReuseIdentifier: "own")
        tableView.register(UITableViewCell.self, forCellReuseIdentifier: "plain")
    }
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        DispatchQueue.main.async { self.report() }
    }

    override func numberOfSections(in tableView: UITableView) -> Int { 4 }
    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int {
        [4, 3, 5, 20][section]
    }
    override func tableView(_ tableView: UITableView, titleForHeaderInSection section: Int) -> String? {
        ["Styles", nil, "Contents", nil][section]
    }
    override func tableView(_ tableView: UITableView, titleForFooterInSection section: Int) -> String? {
        ["After the styles", nil, nil, nil][section]
    }
    override func tableView(_ tableView: UITableView, cellForRowAt path: IndexPath) -> UITableViewCell {
        switch path.section {
        case 0:
            let cell = UITableViewCell(style: UITableViewCell.CellStyle(rawValue: path.row)!, reuseIdentifier: nil)
            cell.textLabel?.text = "Title"
            cell.detailTextLabel?.text = "Detail"
            return cell
        case 1:
            let cell = tableView.dequeueReusableCell(withIdentifier: "plain", for: path)
            cell.textLabel?.text = "Marked"
            if path.row == 0 { cell.accessoryType = .disclosureIndicator }
            if path.row == 1 { cell.accessoryType = .checkmark }
            if path.row == 2 { cell.accessoryView = UISwitch() }
            return cell
        case 2:
            if path.row == 4 {
                let cell = tableView.dequeueReusableCell(withIdentifier: "own", for: path) as! OwnCell
                cell.label.text = "Constraints say how high this cell is, which has two lines of text"
                return cell
            }
            let cell = tableView.dequeueReusableCell(withIdentifier: "plain", for: path)
            var content = path.row == 1 ? UIListContentConfiguration.valueCell() : cell.defaultContentConfiguration()
            content.text = "Content"
            if path.row > 0 { content.secondaryText = "Second" }
            if path.row == 2 { content.image = UIImage(systemName: "star") }
            cell.contentConfiguration = content
            if path.row == 3 {
                cell.contentConfiguration = UIHostingConfiguration {
                    VStack(alignment: .leading) {
                        Text("Hosted")
                        Text("Below").font(.subheadline)
                    }
                }
            }
            return cell
        default:
            let cell = tableView.dequeueReusableCell(withIdentifier: "plain", for: path)
            cell.textLabel?.text = "Row \(path.row)"
            return cell
        }
    }

    private func report() {
        func place(_ r: CGRect) -> String {
            [r.minX, r.minY, r.width, r.height].map { "\(Int($0.rounded()))" }.joined(separator: " ")
        }
        var lines: [String] = []
        for section in 0..<4 {
            lines.append(
                "section \(section): \(place(tableView.rect(forSection: section))), header "
                    + "\(place(tableView.rectForHeader(inSection: section))), footer "
                    + place(tableView.rectForFooter(inSection: section)))
        }
        for path in tableView.indexPathsForVisibleRows ?? [] where path.section < 3 {
            guard let cell = tableView.cellForRow(at: path) else { continue }
            var line =
                "row \(path.section) \(path.row): \(place(tableView.rectForRow(at: path))), content \(place(cell.contentView.frame))"
            for view in [cell.textLabel, cell.detailTextLabel] {
                if cell.contentConfiguration == nil, let view, view.text != nil { line += ", \(place(view.frame))" }
            }
            lines.append(line)
        }
        lines.append("offset \(Int(tableView.contentOffset.y))")
        for line in lines { print("LOG", line) }
        say(lines.joined(separator: "\n"))
    }
}

final class OwnCell: UITableViewCell {
    let label = UILabel()
    override init(style: CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        label.numberOfLines = 0
        label.translatesAutoresizingMaskIntoConstraints = false
        contentView.addSubview(label)
        let margins = contentView.layoutMarginsGuide
        NSLayoutConstraint.activate([
            label.topAnchor.constraint(equalTo: margins.topAnchor),
            label.bottomAnchor.constraint(equalTo: margins.bottomAnchor),
            label.leadingAnchor.constraint(equalTo: margins.leadingAnchor),
            label.trailingAnchor.constraint(equalTo: margins.trailingAnchor),
        ])
    }
    required init?(coder: NSCoder) { nil }
}
