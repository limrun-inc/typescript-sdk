import CoreData

/// What Core Data does, in lines that the test compares with those of Apple's.
func rules(_ container: NSPersistentContainer) throws -> [String] {
    let context = container.viewContext
    var lines: [String] = []

    let trip = Trip(context: context)
    trip.title = "Norway"
    lines.append(
        "defaults \(trip.price ?? 0) \(trip.rating == 0) \(trip.isDone) \(trip.start?.timeIntervalSinceReferenceDate == 0) \(trip.stops?.count ?? -1)"
    )
    for name in ["Oslo", "Bergen", "Fjord"] {
        let stop = Stop(context: context)
        stop.name = name
        trip.addToStops(stop)
    }
    func names() -> String { trip.stops?.compactMap { ($0 as? Stop)?.name }.joined(separator: " ") ?? "" }
    lines.append("ordered \(names())")
    let fjord = trip.stops![2] as! Stop
    trip.removeFromStops(fjord)
    lines.append("removed \(names()) \(fjord.trip == nil)")
    trip.insertIntoStops(fjord, at: 0)
    lines.append("inserted \(names()) \(fjord.trip === trip) \(fjord.nights)")

    let far = Tag("far", in: context)
    let cold = Tag("cold", in: context)
    cold.color = .blue
    far.addToTrips(trip)
    trip.addToTags(cold)
    lines.append("tags \(trip.tags?.count ?? 0) \(cold.trips.contains(trip)) \(cold.color)")
    try context.save()
    lines.append("sorted \(try context.fetch(Tag.byTitle).map(\.title))")
    lines.append("places \(try context.count(for: Place.fetchRequest()))")

    func count(_ format: String, _ arguments: Any...) throws -> Int {
        let request = NSFetchRequest<NSManagedObject>(entityName: "Stop")
        request.predicate = NSPredicate(format: format, argumentArray: arguments)
        return try context.count(for: request)
    }
    lines.append(
        "found \(try count("trip.title == %@", "Norway")) \(try count("name CONTAINS[cd] %@", "ER")) "
            + "\(try count("ANY trip.tags.title IN %@", ["cold", "warm"])) \(try count("%K > %d", "nights", 2)) "
            + "\(try count("trip == %@", trip)) \(try count("SELF IN %@", [fjord]))")

    let clash = Tag("far", in: context)
    clash.color = .blue
    do { try context.save() } catch { lines.append("clash \((error as NSError).code)") }
    context.mergePolicy = NSMergeByPropertyObjectTrumpMergePolicy
    try context.save()
    lines.append("merged \(try context.count(for: Tag.byTitle)) \(far.color) \(clash.managedObjectContext == nil)")

    let sums = NSFetchRequest<NSDictionary>(entityName: "Stop")
    let sum = NSExpressionDescription()
    (sum.name, sum.expressionResultType) = ("sum", .integer64AttributeType)
    sum.expression = NSExpression(forFunction: "sum:", arguments: [NSExpression(forKeyPath: \Stop.nights)])
    (sums.resultType, sums.propertiesToFetch) = (.dictionaryResultType, [sum])
    lines.append("sum \(try context.fetch(sums)[0]["sum"] ?? "")")

    let first = Trip.fetchRequest()
    first.fetchLimit = 1
    lines.append("first \(Trip.entity().name ?? "") \(try context.fetch(first).map { $0.title ?? "" })")

    trip.title = "Iceland"
    lines.append("changed \(trip.changedValues().keys.sorted()) \(trip.committedValues(forKeys: ["title"])["title"]!)")
    context.rollback()
    lines.append("back \(trip.title ?? "") \(context.hasChanges)")

    context.delete(trip)
    try context.save()
    lines.append("deleted \(try context.count(for: Stop.fetchRequest())) \(far.trips.count)")
    let late = Trip(context: context)
    do { try context.save() } catch { lines.append("missing \((error as NSError).code)") }
    context.delete(late)
    lines.append("unsaved \(context.hasChanges)")
    return lines
}
