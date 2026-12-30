import SwiftUI

@main
struct TasksApp: App {
    var body: some Scene { WindowGroup { TaskList() } }
}

struct Item: Identifiable, Equatable {
    enum Priority: String, CaseIterable { case low, normal, high }
    let id: Int
    var title: String
    var priority = Priority.normal
    var isDone = false
}

struct TaskList: View {
    enum Filter: String, CaseIterable { case all, open, done }

    @State private var items = [
        Item(id: 1, title: "Buy groceries", priority: .high),
        Item(id: 2, title: "Call the plumber"),
        Item(id: 3, title: "Water the plants", isDone: true),
        Item(id: 4, title: "Book flights", priority: .low),
    ]
    @State private var filter = Filter.all
    @State private var draft = ""
    @State private var editing: Item?

    private var shown: [Item] {
        switch filter {
        case .all: items
        case .open: items.filter { !$0.isDone }
        case .done: items.filter(\.isDone)
        }
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                Picker("Filter", selection: $filter) {
                    ForEach(Filter.allCases, id: \.self) { Text($0.rawValue.capitalized) }
                }
                .pickerStyle(.segmented)
                .padding()
                if shown.isEmpty {
                    ContentUnavailableView(
                        "Nothing here", systemImage: "checkmark.circle", description: Text("Try another filter."))
                } else {
                    List {
                        ForEach(shown) { item in
                            TaskRow(item: item) { toggle(item) }
                                .swipeActions(edge: .trailing) {
                                    Button("Remove", role: .destructive) { remove(item) }
                                    Button("Edit") { editing = item }.tint(.blue)
                                }
                        }
                    }
                    .listStyle(.plain)
                }
            }
            .safeAreaInset(edge: .bottom) { newTask }
            .navigationTitle("Tasks")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Text("\(items.filter { !$0.isDone }.count) left").foregroundStyle(.secondary)
                        .contentTransition(.numericText()).fixedSize()
                }
            }
            .sheet(item: $editing) { item in
                EditTask(item: item) { changed in
                    if let index = items.firstIndex(where: { $0.id == changed.id }) { items[index] = changed }
                }
                .presentationDetents([.medium])
            }
        }
    }

    private var newTask: some View {
        HStack {
            TextField("New task", text: $draft).textFieldStyle(.roundedBorder).onSubmit(add)
            Button("Add task", systemImage: "plus.circle.fill", action: add).labelStyle(.iconOnly).font(.title2)
                .disabled(draft.isEmpty)
        }
        .padding()
        .background(.bar)
    }

    private func add() {
        guard !draft.isEmpty else { return }
        withAnimation { items.append(Item(id: (items.map(\.id).max() ?? 0) + 1, title: draft)) }
        draft = ""
    }

    private func toggle(_ item: Item) {
        guard let index = items.firstIndex(of: item) else { return }
        withAnimation(.easeInOut(duration: 0.3)) { items[index].isDone.toggle() }
    }

    private func remove(_ item: Item) { withAnimation { items.removeAll { $0.id == item.id } } }
}

struct TaskRow: View {
    let item: Item
    let toggle: () -> Void

    var body: some View {
        HStack {
            Button(action: toggle) {
                Image(systemName: item.isDone ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(item.isDone ? .green : .secondary).font(.title3)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Finish \(item.title)")
            Text(item.title).strikethrough(item.isDone).opacity(item.isDone ? 0.4 : 1)
            Spacer()
            if item.priority == .high {
                Text("High").font(.caption.bold()).padding(.horizontal, 8).padding(.vertical, 3)
                    .background(.red.opacity(0.15), in: .capsule).foregroundStyle(.red)
            }
        }
    }
}

struct EditTask: View {
    @Environment(\.dismiss) private var dismiss
    @State var item: Item
    let save: (Item) -> Void

    var body: some View {
        NavigationStack {
            Form {
                TextField("Title", text: $item.title)
                Picker("Priority", selection: $item.priority) {
                    ForEach(Item.Priority.allCases, id: \.self) { Text($0.rawValue.capitalized) }
                }
                .pickerStyle(.inline)
            }
            .navigationTitle("Edit Task")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        save(item)
                        dismiss()
                    }
                }
            }
        }
    }
}

#Preview { TaskList() }
