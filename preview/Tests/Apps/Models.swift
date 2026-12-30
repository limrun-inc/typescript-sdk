import Combine
import SwiftData
import SwiftUI
import UIKit

/// What bigger apps lean on: SwiftData, objects with a publisher of their own, UIKit fields and a second window.
@main struct ModelsApp: App {
    var body: some Scene {
        WindowGroup {
            NavigationView {
                List {
                    NavigationLink("Rules") { Rules() }
                    NavigationLink("Files") { Files() }
                    NavigationLink("Trips") { TripList() }
                    NavigationLink("Counter") { Counter() }
                    NavigationLink("Field") { FieldPage() }
                    NavigationLink("Window") { WindowPage() }
                    NavigationLink("Pages") {
                        TabView { NavigationLink("Go on") { Text("Arrived") } }.tabViewStyle(.page)
                    }
                }
            }
        }
        .modelContainer(for: Trip.self)
    }
}

@Model final class Trip {
    @Attribute(.unique) var name: String
    var stars: Int
    @Relationship(deleteRule: .cascade, inverse: \Stop.trip) var stops: [Stop] = []
    init(name: String, stars: Int = 0) { (self.name, self.stars) = (name, stars) }
}
@Model final class Stop {
    var city: String
    var trip: Trip?
    init(_ city: String, trip: Trip? = nil) { (self.city, self.trip) = (city, trip) }
}

/// Each answer is what the same code printed with Apple's framework on macOS 27.2: see Specs/Platform/SwiftData.md.
struct Files: View {
    @State private var answers = ""
    var body: some View { Text(answers).onAppear { answers = (try? ask()) ?? "failed" } }

    private func ask() throws -> String {
        let file = URL.temporaryDirectory.appending(path: "\(UUID().uuidString).store")
        func open(_ place: ModelConfiguration) throws -> ModelContext {
            ModelContext(try ModelContainer(for: Trip.self, configurations: place))
        }
        let context = try open(ModelConfiguration(url: file))
        context.insert(Trip(name: "Alps", stars: 3))
        try context.save()
        let same = try open(ModelConfiguration(url: file)).fetchCount(FetchDescriptor<Trip>())
        let memory = try open(ModelConfiguration(isStoredInMemoryOnly: true)).fetchCount(FetchDescriptor<Trip>())
        return "same file \(same), in memory \(memory)"
    }
}

struct Rules: View {
    @State private var answers = ""
    var body: some View { Text(answers).onAppear { answers = (try? ask().joined(separator: " ")) ?? "failed" } }

    private func ask() throws -> [String] {
        let container = try ModelContainer(
            for: Trip.self, configurations: ModelConfiguration(isStoredInMemoryOnly: true))
        let context = ModelContext(container)
        var answers: [String] = []
        func say(_ name: String, _ value: some CustomStringConvertible) { answers.append("\(name)=\(value)") }
        func trips() throws -> [Trip] { try context.fetch(FetchDescriptor<Trip>(sortBy: [SortDescriptor(\.name)])) }

        let alps = Trip(name: "Alps", stars: 3)
        let bern = Stop("Bern", trip: alps)
        say("inverse", alps.stops.count)
        context.insert(alps)
        say("unsaved", try trips().count)
        say("related", try context.fetchCount(FetchDescriptor<Stop>()))
        try context.save()

        context.insert(Trip(name: "Alps", stars: 5))
        say("clash", try trips().count)
        try context.save()
        say("merged", "\(try trips().count),\(alps.stars),\(alps.stops.count)")

        alps.stars = 1
        context.insert(Trip(name: "Coast"))
        context.rollback()
        say("rollback", "\(alps.stars),\(try trips().count)")

        for (name, stars) in [("Dunes", 2), ("Fjord", 4)] { context.insert(Trip(name: name, stars: stars)) }
        let good = #Predicate<Trip> { $0.stars > 3 && $0.name != "Alps" }
        say("where", try context.fetch(FetchDescriptor(predicate: good)).map(\.name).joined())

        context.delete(alps)
        say("cascade", try context.fetchCount(FetchDescriptor<Stop>()))
        say("deleted", alps.isDeleted)
        try context.save()
        say("gone", bern.modelContext == nil)
        return answers
    }
}

struct TripList: View {
    @Environment(\.modelContext) private var context
    @Query(sort: \Trip.name) private var trips: [Trip]
    var body: some View {
        VStack {
            Text(trips.isEmpty ? "No trips" : trips.map { "\($0.name) \($0.stars)" }.joined(separator: ", "))
            Button("Add Oslo") { context.insert(Trip(name: "Oslo")) }
            Button("Rate it") { trips.first?.stars += 1 }
            Button("Remove it") { trips.first.map(context.delete) }
        }
    }
}

final class Clicks: ObservableObject {
    let objectWillChange = PassthroughSubject<Void, Never>()
    private(set) var count = 0
    func add() {
        objectWillChange.send()
        count += 1
    }
}
struct Counter: View {
    @StateObject private var clicks = Clicks()
    var body: some View {
        VStack {
            Text("Clicks: \(clicks.count)")
            Button("Click") { clicks.add() }
        }
    }
}

struct FieldPage: View {
    @State private var text = ""
    @State private var isReturned = false
    var body: some View {
        VStack {
            Digits(text: $text, isReturned: $isReturned).frame(height: 40)
            Text("Digits: \(text)\(isReturned ? "!" : "")")
        }
    }
}
/// Refuses letters, as many fields for numbers do.
struct Digits: UIViewRepresentable {
    @Binding var text: String
    @Binding var isReturned: Bool
    func makeUIView(context: Context) -> UITextField {
        let field = UITextField()
        (field.placeholder, field.borderStyle, field.delegate) = ("Number", .roundedRect, context.coordinator)
        field.addTarget(context.coordinator, action: #selector(Coordinator.changed), for: .editingChanged)
        return field
    }
    func updateUIView(_ field: UITextField, context: Context) { field.text = text }
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    final class Coordinator: NSObject, UITextFieldDelegate {
        let page: Digits
        init(_ page: Digits) { self.page = page }
        @objc func changed(_ field: UITextField) { page.text = field.text ?? "" }
        func textField(
            _ textField: UITextField, shouldChangeCharactersIn range: NSRange, replacementString string: String
        ) -> Bool { string.allSatisfy(\.isNumber) }
        func textFieldShouldReturn(_ textField: UITextField) -> Bool {
            page.isReturned = true
            return true
        }
    }
}

struct WindowPage: View {
    @State private var window: UIWindow?
    var body: some View {
        Button("Open a window") {
            guard let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene else { return }
            let new = UIWindow(windowScene: scene)
            new.windowLevel = .alert
            new.rootViewController = UIHostingController(rootView: Button("Close the window") { new.isHidden = true })
            new.isHidden = false
            window = new
        }
    }
}
