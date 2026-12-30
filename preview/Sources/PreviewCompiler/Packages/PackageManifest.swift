import Foundation

/// The parts of a `Package.swift` that a build needs, read from `swift package dump-package`.
struct PackageManifest {
    struct Target {
        var name: String
        var kind: String
        var path: String?
        var sources: [String]?
        var exclude: [String]
        var headers: String
        /// Names of targets in this package, and of products in others.
        var dependencies: [String]
        /// What the package says to bundle, and whether folders stay as they are.
        var resources: [(path: String, isCopied: Bool)]
        var settings: SwiftSettings
        var cArguments: [String] = []
        /// Folders of headers, from the target's own.
        var headerFolders: [String] = []
    }

    var name: String
    var developmentLanguage: String
    var targets: [Target]
    /// The targets behind each library.
    var products: [String: [String]]
    var toolsVersion: Int

    init(_ json: Data) throws {
        guard let root = try JSONSerialization.jsonObject(with: json) as? [String: Any],
            let name = root["name"] as? String
        else { throw Failure("Cannot read a package description") }
        self.name = name
        developmentLanguage = root["defaultLocalization"] as? String ?? "en"
        let tools = (root["toolsVersion"] as? [String: Any])?["_version"] as? String ?? "5"
        toolsVersion = Int(tools.prefix { $0 != "." }) ?? 5
        products = [:]
        for product in root["products"] as? [[String: Any]] ?? [] {
            guard let name = product["name"] as? String else { continue }
            products[name] = product["targets"] as? [String] ?? []
        }
        let languages = root["swiftLanguageVersions"] as? [String]
        let swift6 = languages.map { $0.contains { $0.hasPrefix("6") } } ?? (toolsVersion >= 6)
        targets = (root["targets"] as? [[String: Any]] ?? []).map { Self.target($0, version: swift6 ? "6" : "5") }
    }

    private static func target(_ entry: [String: Any], version: String) -> Target {
        var target = Target(
            name: entry["name"] as? String ?? "", kind: entry["type"] as? String ?? "", path: entry["path"] as? String,
            sources: entry["sources"] as? [String], exclude: entry["exclude"] as? [String] ?? [],
            headers: entry["publicHeadersPath"] as? String ?? "include",
            dependencies: (entry["dependencies"] as? [[String: [Any]]] ?? []).compactMap(dependency),
            resources: (entry["resources"] as? [[String: Any]] ?? []).compactMap { resource in
                let rule = resource["rule"] as? [String: Any] ?? [:]
                return (resource["path"] as? String).map { ($0, rule["copy"] != nil) }
            },
            settings: SwiftSettings(version: version, conditions: ["SWIFT_PACKAGE"]))
        for setting in entry["settings"] as? [[String: Any]] ?? [] where isForUs(setting["condition"]) {
            guard let kind = setting["kind"] as? [String: [String: Any]], let (name, content) = kind.first else {
                continue
            }
            let value = content["_0"] as? String ?? ""
            let isSwift = setting["tool"] as? String == "swift"
            switch name {
            case "define" where isSwift: target.settings.conditions.append(value)
            case "define": target.cArguments.append("-D" + value)
            case "enableUpcomingFeature": target.settings.features.append(value)
            case "enableExperimentalFeature": target.settings.experimentalFeatures.append(value)
            case "swiftLanguageMode", "swiftLanguageVersion": target.settings.version = value.hasPrefix("6") ? "6" : "5"
            case "defaultIsolation": target.settings.mainActor = value.contains("MainActor")
            case "headerSearchPath": target.headerFolders.append(value)
            default: break
            }
        }
        return target
    }

    /// The name in `{"product": ["Name", "package", aliases, condition]}` and its shorter relatives.
    private static func dependency(_ entry: [String: [Any]]) -> String? {
        guard let parts = entry.values.first, let name = parts.first as? String, isForUs(parts.last) else {
            return nil
        }
        return name
    }

    /// An app believes that it runs on iOS, and what a package does for WebAssembly is needed here too.
    private static func isForUs(_ condition: Any?) -> Bool {
        guard let condition = condition as? [String: Any] else { return true }
        let platforms = condition["platformNames"] as? [String] ?? []
        let configuration = condition["config"] as? String ?? "debug"
        return (platforms.isEmpty || platforms.contains("ios") || platforms.contains("wasi"))
            && configuration == "debug"
    }
}
