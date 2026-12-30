import Foundation

/// Translations read from Xcode's three file formats, in the one form that the runtime understands.
///
/// A text is a string, `{"plural": {"one": …, "other": …}}`, or `{"format": "%#@name@ …", "vars": {"name": …}}` where
/// each variable has the plural forms in `forms` and may say in `arg` which argument it counts.
/// The runtime reads it in Runtime/SwiftUI/Text/StringTable.swift.
struct StringTables {
    typealias Texts = [String: Any]
    /// Texts by language, then table.
    private(set) var tables: [String: [String: Texts]] = [:]

    private mutating func add(_ texts: Texts, _ language: String, _ table: String) {
        tables[language, default: [:]][table, default: [:]].merge(texts) { _, new in new }
    }

    /// Reads a file if it holds strings. Returns whether it did.
    mutating func read(_ resource: Resource, developmentLanguage: String) throws -> Bool {
        let file = resource.url
        let table = file.deletingPathExtension().lastPathComponent
        let folder = resource.path.contains("/") ? String(resource.path.prefix { $0 != "/" }.dropLast(6)) : "Base"
        let language = folder == "Base" ? developmentLanguage : folder
        func properties() throws -> Texts {
            let content = try PropertyListSerialization.propertyList(from: Data(contentsOf: file), format: nil)
            guard let texts = content as? Texts else { throw Failure("Cannot read \(file.path)") }
            return texts
        }
        switch file.pathExtension {
        case "strings": add(try properties(), language, table)
        case "stringsdict": add(try properties().compactMapValues(Self.rule), language, table)
        case "xcstrings":
            guard let catalog = try JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? [String: Any],
                let strings = catalog["strings"] as? [String: [String: Any]]
            else { throw Failure("Cannot read \(file.path)") }
            // Every language the catalog mentions counts as one that the app speaks, even with nothing to look up.
            add([:], catalog["sourceLanguage"] as? String ?? developmentLanguage, table)
            for (key, entry) in strings {
                for (language, text) in entry["localizations"] as? [String: [String: Any]] ?? [:] {
                    if let text = Self.text(text) { add([key: text], language, table) }
                }
            }
        default: return false
        }
        return true
    }

    /// One translation of a string catalog.
    private static func text(_ entry: [String: Any]) -> Any? {
        if let variations = entry["variations"] as? [String: [String: [String: Any]]] {
            if let devices = variations["device"], let one = devices["iphone"] ?? devices["other"] { return text(one) }
            if let plural = variations["plural"] { return ["plural": plural.compactMapValues(text)] }
        }
        guard let value = (entry["stringUnit"] as? [String: Any])?["value"] as? String else { return nil }
        guard let variables = entry["substitutions"] as? [String: [String: Any]] else { return value }
        return [
            "format": value,
            "vars": variables.mapValues { variable in
                let forms = (text(variable) as? [String: Any])?["plural"] ?? [:]
                return variable["argNum"].map { ["arg": $0, "forms": forms] } ?? ["forms": forms]
            },
        ]
    }

    /// One entry of a `.stringsdict` file.
    private static func rule(_ entry: Any) -> Any? {
        guard let entry = entry as? [String: Any] else { return entry as? String }
        for key in ["NSStringDeviceSpecificRuleType", "NSStringVariableWidthRuleType"] {
            guard let choices = entry[key] as? [String: String] else { continue }
            return choices["iphone"] ?? choices["other"]
                ?? choices.max { (Int($0.key) ?? 0) < (Int($1.key) ?? 0) }?.value
        }
        guard let format = entry["NSStringLocalizedFormatKey"] as? String else { return nil }
        let kinds = ["zero", "one", "two", "few", "many", "other"]
        return [
            "format": format,
            "vars": entry.compactMapValues { $0 as? [String: String] }.mapValues { variable in
                ["forms": variable.filter { kinds.contains($0.key) }]
            },
        ]
    }
}
