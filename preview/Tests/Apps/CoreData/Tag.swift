import CoreData

/// The model leaves this class to the app.
public final class Tag: NSManagedObject {
    enum Color: Int32 { case red = 1, blue }
    @NSManaged var title: String
    @NSManaged private var colorNumber: Int32
    @NSManaged var trips: Set<Trip>

    var color: Color {
        get { Color(rawValue: colorNumber) ?? .red }
        set { colorNumber = newValue.rawValue }
    }
    convenience init(_ title: String, in context: NSManagedObjectContext) {
        self.init(context: context)
        self.title = title
    }
    static var byTitle: NSFetchRequest<Tag> {
        let request = NSFetchRequest<Tag>(entityName: "Tag")
        request.sortDescriptors = [NSSortDescriptor(key: #keyPath(Tag.title), ascending: true)]
        return request
    }
}
/// Xcode writes this class, so what the app overrides is in an extension.
extension Trip {
    override public func awakeFromInsert() {
        super.awakeFromInsert()
        start = Date(timeIntervalSinceReferenceDate: 0)
    }
}
extension Tag {
    @objc(addTripsObject:) @NSManaged func addToTrips(_ value: Trip)
    @objc(removeTripsObject:) @NSManaged func removeFromTrips(_ value: Trip)
}
