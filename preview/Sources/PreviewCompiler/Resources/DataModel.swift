import Foundation

/// The entities of an `.xcdatamodeld` file, and the Swift code that Xcode would generate for them.
struct DataModel {
    private struct Entity {
        var name: String, attributes: [String: String]
        /// Attributes and relations, in the order of the file.
        var properties: [(kind: String, attributes: [String: String])] = []
        var unique: [[String]] = []

        /// Nil if the app is content with `NSManagedObject`.
        var className: String? {
            guard let name = attributes["representedClassName"], !name.isEmpty, name != "NSManagedObject" else {
                return nil
            }
            return name.split(separator: ".").last.map(String.init)
        }
        /// Whether Xcode writes the class or only its properties. Nil if the app has both.
        var generates: String? { attributes["codeGenerationType"] }
    }
    let name: String
    private var entities: [Entity] = []

    init(_ file: URL) throws {
        name = file.deletingPathExtension().lastPathComponent
        let reader = Reader()
        guard let parser = XMLParser(contentsOf: try Self.current(file).appendingPathComponent("contents")) else {
            throw Failure("The Core Data model \(file.lastPathComponent) cannot be read")
        }
        parser.delegate = reader
        guard parser.parse() else { throw Failure("The Core Data model \(file.lastPathComponent) cannot be read") }
        entities = reader.entities
    }

    /// The folder has one model for every version.
    private static func current(_ file: URL) throws -> URL {
        if file.pathExtension == "xcdatamodel" { return file }
        if let data = try? Data(contentsOf: file.appendingPathComponent(".xccurrentversion")),
            let list = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any],
            let name = list["_XCCurrentVersionName"] as? String
        {
            return file.appendingPathComponent(name)
        }
        let versions = try FileManager.default.contentsOfDirectory(at: file, includingPropertiesForKeys: nil)
            .filter { $0.pathExtension == "xcdatamodel" }.sorted { $0.path < $1.path }
        guard let first = versions.first else { throw Failure("\(file.lastPathComponent) has no model in it") }
        return first
    }

    private final class Reader: NSObject, XMLParserDelegate {
        var entities: [Entity] = []
        func parser(
            _ parser: XMLParser, didStartElement element: String, namespaceURI: String?, qualifiedName: String?,
            attributes: [String: String]
        ) {
            if element == "entity" {
                entities.append(Entity(name: attributes["name"] ?? "", attributes: attributes))
            } else if entities.isEmpty {
                return
            } else if ["attribute", "relationship"].contains(element) {
                entities[entities.count - 1].properties.append((element, attributes))
            } else if element == "uniquenessConstraint" {
                entities[entities.count - 1].unique.append([])
            } else if element == "constraint", let name = attributes["value"] {
                let entity = entities.count - 1
                entities[entity].unique[entities[entity].unique.count - 1].append(name)
            }
        }
    }

    // MARK: Classes

    /// The classes and properties that Xcode generates. The app never sees them in its folder.
    /// - Parameter overriding: What extensions of the app override, by the name of the class. Objective-C lets them,
    ///   Swift alone does not, so the class overrides it and calls them.
    func classes(overriding: [String: [ExtensionOverride]] = [:]) -> String {
        entities.map { code($0, overriding: $0.className.flatMap { overriding[$0] } ?? []) }.joined()
    }
    var classNames: [String] { entities.filter { $0.generates == "class" }.compactMap(\.className) }

    private func className(of entity: String?) -> String {
        entities.first { $0.name == entity }?.className ?? "NSManagedObject"
    }
    private func code(_ entity: Entity, overriding: [ExtensionOverride]) -> String {
        guard let type = entity.className, let generates = entity.generates else { return "" }
        var code = ""
        if generates == "class" {
            let own = overriding.map(\.dispatcher).joined(separator: "; ")
            code += "public class \(type): \(className(of: entity.attributes["parentEntity"])) {\(own)}\n"
        }
        code += "extension \(type) {\n"
        code += "    public class func fetchRequest() -> NSFetchRequest<\(type)> { "
        code += "NSFetchRequest<\(type)>(entityName: \(entity.name.debugDescription)) }\n"
        for (kind, attributes) in entity.properties {
            guard let name = attributes["name"] else { continue }
            let isMany = attributes["toMany"] == "YES"
            let isOrdered = attributes["ordered"] == "YES"
            let target = className(of: attributes["destinationEntity"])
            let swift =
                kind == "attribute"
                ? Self.type(attributes) : isMany ? (isOrdered ? "NSOrderedSet?" : "NSSet?") : target + "?"
            code += "    public var `\(name)`: \(swift) { \(Self.accessors(name)) }\n"
            guard isMany else { continue }
            let Name = name.prefix(1).uppercased() + name.dropFirst()
            let set = isOrdered ? "NSOrderedSet" : "NSSet"
            for value in [target, set] {
                code += "    public func addTo\(Name)(_ value: \(value)) { _add(\"\(name)\", value) }\n"
                code += "    public func removeFrom\(Name)(_ value: \(value)) { _remove(\"\(name)\", value) }\n"
            }
            guard isOrdered else { continue }
            code += "    public func insertInto\(Name)(_ value: \(target), at index: Int) { "
            code += "_add(\"\(name)\", value, at: index) }\n"
            code += "    public func removeFrom\(Name)(at index: Int) { _remove(\"\(name)\", at: index) }\n"
            code += "    public func replace\(Name)(at index: Int, with value: \(target)) { "
            code += "_replace(\"\(name)\", at: index, with: value) }\n"
        }
        code += "}\n"
        // An entity that has a parent is identifiable already.
        return entity.attributes["parentEntity"] == nil ? code + "extension \(type): Identifiable {}\n" : code
    }
    /// What stands behind `@NSManaged`.
    static func accessors(_ name: String) -> String {
        "get { _managed(\"\(name)\") } set { _setManaged(\"\(name)\", newValue) }"
    }
    private static func type(_ attributes: [String: String]) -> String {
        let isScalar = attributes["usesScalarValueType"] != "NO"
        switch attributes["attributeType"] {
        case "Integer 16": return isScalar ? "Int16" : "NSNumber?"
        case "Integer 32": return isScalar ? "Int32" : "NSNumber?"
        case "Integer 64": return isScalar ? "Int64" : "NSNumber?"
        case "Double": return isScalar ? "Double" : "NSNumber?"
        case "Float": return isScalar ? "Float" : "NSNumber?"
        case "Boolean": return isScalar ? "Bool" : "NSNumber?"
        case "Decimal": return "NSDecimalNumber?"
        case "String": return "String?"
        case "Date": return attributes["usesScalarValueType"] == "YES" ? "TimeInterval" : "Date?"
        case "Binary": return "Data?"
        case "UUID": return "UUID?"
        case "URI": return "URL?"
        case "Transformable": return (attributes["customClassName"] ?? "NSObject") + "?"
        default: return "NSObject?"
        }
    }

    // MARK: The model

    /// The statement that lets the app find the model by its name.
    /// - Parameter types: The classes there are. An entity whose class is missing works without it, as in Xcode.
    func registration(types: Set<String>) -> String {
        let all = entities.map { entity in
            let known = entity.className.flatMap { entity.generates == "class" || types.contains($0) ? $0 : nil }
            var line = "_ModelEntity(\(entity.name.debugDescription), \(known ?? "NSManagedObject").self, "
            if let parent = entity.attributes["parentEntity"] { line += "parent: \(parent.debugDescription), " }
            if entity.attributes["isAbstract"] == "YES" { line += "isAbstract: true, " }
            if !entity.unique.isEmpty { line += "unique: \(entity.unique), " }
            return line + "[\(entity.properties.compactMap(Self.property).joined(separator: ", "))])"
        }
        return "_dataModels[\(name.debugDescription)] = { NSManagedObjectModel([\(all.joined(separator: ",\n"))]) }"
    }
    private static func property(_ kind: String, _ attributes: [String: String]) -> String? {
        guard let name = attributes["name"]?.debugDescription else { return nil }
        let isOptional = attributes["optional"] == "YES"
        guard kind == "attribute" else {
            let rules = ["Cascade": "cascade", "Deny": "deny", "No Action": "noAction"]
            let rule = rules[attributes["deletionRule"] ?? ""] ?? "nullify"
            return ".relation(\(name), to: \((attributes["destinationEntity"] ?? "").debugDescription), "
                + "inverse: \(attributes["inverseName"]?.debugDescription ?? "nil"), "
                + "isMany: \(attributes["toMany"] == "YES"), isOrdered: \(attributes["ordered"] == "YES"), "
                + "rule: .\(rule)DeleteRule, isOptional: \(isOptional))"
        }
        let types = [
            "Integer 16": "integer16", "Integer 32": "integer32", "Integer 64": "integer64", "Decimal": "decimal",
            "Double": "double", "Float": "float", "String": "string", "Boolean": "boolean", "Date": "date",
            "Binary": "binaryData", "UUID": "UUID", "URI": "URI", "Transformable": "transformable",
        ]
        let type = types[attributes["attributeType"] ?? ""] ?? "undefined"
        let value = value(type, attributes).map { ", value: \($0)" } ?? ""
        return ".attribute(\(name), .\(type)AttributeType, isOptional: \(isOptional)\(value))"
    }
    private static func value(_ type: String, _ attributes: [String: String]) -> String? {
        if type == "date" {
            return attributes["defaultDateTimeInterval"].flatMap(Double.init)
                .map { "Date(timeIntervalSinceReferenceDate: \($0))" }
        }
        guard let text = attributes["defaultValueString"] else { return nil }
        switch type {
        case "boolean": return "\(text == "YES")"
        case "integer16", "integer32", "integer64": return Int(text).map { "\($0)" }
        case "double", "float", "decimal": return Double(text).map { "\($0)" }
        case "string": return text.debugDescription
        case "UUID": return "UUID(uuidString: \(text.debugDescription))"
        case "URI": return "URL(string: \(text.debugDescription))"
        default: return nil
        }
    }
}
