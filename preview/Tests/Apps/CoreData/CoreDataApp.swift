import CoreData
import SwiftUI

@main struct CoreDataApp: App {
    private let container = NSPersistentContainer(name: "Trips")
    init() { container.loadPersistentStores { _, error in if let error { fatalError("\(error)") } } }
    var body: some Scene {
        WindowGroup {
            NavigationStack {
                List {
                    NavigationLink("Rules") { RulesPage() }
                    NavigationLink("Trips") { TripsPage(controller: Trips(container.viewContext)) }
                }
            }
            .environment(\.managedObjectContext, container.viewContext)
        }
    }
}

struct RulesPage: View {
    @State private var lines: [String] = []
    var body: some View {
        VStack { ForEach(lines, id: \.self) { Text($0).font(.caption) } }
            .onAppear {
                let container = NSPersistentContainer(name: "Trips")
                container.loadPersistentStores { _, _ in }
                do { lines = try rules(container) } catch { lines = ["\(error)"] }
            }
    }
}

struct TripsPage: View {
    @Environment(\.managedObjectContext) private var context
    @FetchRequest(sortDescriptors: [SortDescriptor(\Trip.title)]) private var trips: FetchedResults<Trip>
    @SectionedFetchRequest(
        sectionIdentifier: \Trip.isDone,
        sortDescriptors: [SortDescriptor(\Trip.isDone, order: .reverse), SortDescriptor(\Trip.title)])
    private var sections: SectionedFetchResults<Bool, Trip>
    @StateObject var controller: Trips
    var body: some View {
        VStack {
            Text("All " + trips.map { $0.title ?? "" }.joined(separator: " "))
            Text(sections.map { "\($0.id ? "done" : "open") \($0.count)" }.joined(separator: ", "))
            Text("Heard " + controller.changes.joined(separator: " "))
            ForEach(trips) { TripRow(trip: $0) }
            Button("Add two") {
                for title in ["Rome", "Oslo"] { Trip(context: context).title = title }
                try? context.save()
            }
            Button("Turn around") { trips.sortDescriptors = [SortDescriptor(\.title, order: .reverse)] }
            Button("Only Rome") { trips.nsPredicate = NSPredicate(format: "title BEGINSWITH %@", "R") }
            Button("Delete Rome") {
                context.delete(trips.first { $0.title == "Rome" }!)
                try? context.save()
            }
        }
    }
}
struct TripRow: View {
    @ObservedObject var trip: Trip
    var body: some View {
        Toggle("\(trip.title ?? "") \(trip.isDone ? "is done" : "is open")", isOn: $trip.isDone)
            .toggleStyle(.button)
    }
}

/// Follows the trips without a view's help.
final class Trips: NSObject, ObservableObject, NSFetchedResultsControllerDelegate {
    @Published var changes: [String] = []
    private let controller: NSFetchedResultsController<Trip>
    init(_ context: NSManagedObjectContext) {
        let request: NSFetchRequest<Trip> = Trip.fetchRequest()
        request.sortDescriptors = [NSSortDescriptor(keyPath: \Trip.title, ascending: true)]
        controller = NSFetchedResultsController(
            fetchRequest: request, managedObjectContext: context, sectionNameKeyPath: nil, cacheName: nil)
        super.init()
        controller.delegate = self
        try? controller.performFetch()
    }
    func controller(
        _ controller: NSFetchedResultsController<any NSFetchRequestResult>, didChange object: Any,
        at indexPath: IndexPath?, for type: NSFetchedResultsChangeType, newIndexPath: IndexPath?
    ) {
        let kind = [NSFetchedResultsChangeType.insert: "+", .delete: "-", .update: "~", .move: ">"][type]!
        changes.append(kind + "\((newIndexPath ?? indexPath)![1])")
    }
}
