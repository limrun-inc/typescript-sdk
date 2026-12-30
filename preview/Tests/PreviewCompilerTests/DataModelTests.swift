import Foundation
import Testing

@testable import PreviewCompiler

/// The code is checked against what `momc --action generate` of Xcode 27 wrote for the same model.
@Suite struct DataModelTests {
    private func model() throws -> DataModel {
        let tests = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
        return try DataModel(tests.appendingPathComponent("Apps/CoreData/Trips.xcdatamodeld"))
    }

    @Test func propertiesHaveTheTypesOfXcode() throws {
        let classes = try model().classes()
        for line in [
            "public class Trip: NSManagedObject {", "public class Stop: Place {", "public var `isDone`: Bool ",
            "public var `price`: NSDecimalNumber? ", "public var `rating`: NSNumber? ", "public var `start`: Date? ",
            "public var `nights`: Int16 ", "public var `stops`: NSOrderedSet? ", "public var `tags`: NSSet? ",
            "public func addToTags(_ value: Tag)", "public func insertIntoStops(_ value: Stop, at index: Int)",
            "extension Trip: Identifiable", "extension Place: Identifiable",
        ] { #expect(classes.contains(line), "\(line)") }
    }

    @Test func readsTheCurrentVersion() throws { #expect(try !model().classes().contains("oldName")) }

    @Test func leavesToTheAppWhatItWrites() throws {
        #expect(try !model().classes().contains("class Tag"))
        // Without the class, the entity works with plain objects.
        #expect(try model().registration(types: ["Tag"]).contains("\"Tag\", Tag.self"))
        #expect(try model().registration(types: []).contains("\"Tag\", NSManagedObject.self"))
    }

    @Test func managedPropertiesAskCoreData() {
        let source = """
            class Item: NSManagedObject {
                @NSManaged public var name: String? // its name
                @NSManaged var list: List?
                @objc(addPartsObject:) @NSManaged func addToParts(_ value: Part)
                override init(entity: NSEntityDescription, insertInto context: NSManagedObjectContext?) {}
                let path = #keyPath(Item.list.title)
            }
            """
        let expected = """
            class Item: NSManagedObject {
                 public var name: String? { get { _managed("name") } set { _setManaged("name", newValue) } } // its name
                 var list: List? { get { _managed("list") } set { _setManaged("list", newValue) } }
                  func addToParts(_ value: Part) { _add("parts", value) }
                required init(entity: NSEntityDescription, insertInto context: NSManagedObjectContext?) {}
                let path = "list.title"
            }
            """
        #expect(SourceRewriter(file: 0, source: source).rewritten() == expected)
    }
}
