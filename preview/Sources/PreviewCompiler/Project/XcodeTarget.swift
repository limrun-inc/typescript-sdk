import Foundation

/// A target of an Xcode project, whichever way its file is written.
struct XcodeTarget {
    var name: String
    var isApp: Bool
    /// Build settings for debugging on a simulator.
    private(set) var settings: [String: String] = [:]

    /// - Parameter layers: Settings of the project and then of the target, which win.
    init(name: String, isApp: Bool, layers: [[String: String]], configuration: String?) {
        self.name = name
        self.isApp = isApp
        for layer in layers {
            // `KEY[sdk=iphonesimulator*]` wins over `KEY`.
            for (key, value) in layer where !key.contains("[") { settings[key] = value }
            for (key, value) in layer where key.contains("[") {
                let parts = key.split(whereSeparator: { "[]".contains($0) }).map(String.init)
                let holds = parts.dropFirst().allSatisfy { condition in
                    condition == "config=\(configuration ?? "")"
                        || condition.hasPrefix("sdk=")
                            && "iphonesimulator".hasPrefix(condition.dropFirst(4).prefix { $0 != "*" })
                }
                if holds, let name = parts.first { settings[name] = value }
            }
        }
    }

    private var isForPhones: Bool {
        guard let sdk = settings["SDKROOT"], sdk != "auto" else {
            return settings["SUPPORTED_PLATFORMS"]?.contains("iphoneos") ?? true
        }
        return sdk.hasPrefix("iphone")
    }

    /// The target to show: the one asked for, or else an app for iPhones.
    static func choice(of targets: [XcodeTarget], named name: String?) throws -> Int {
        let sorted = targets.indices.sorted { targets[$0].name < targets[$1].name }
        if let name {
            if let index = sorted.first(where: { targets[$0].name == name }) { return index }
            let names = sorted.map { targets[$0].name }.joined(separator: ", ")
            throw Failure("No target named \(name). Targets: \(names)")
        }
        let apps = sorted.filter { targets[$0].isApp }
        guard let index = apps.first(where: { targets[$0].isForPhones }) ?? apps.first ?? sorted.first else {
            throw Failure("The project has no targets")
        }
        return index
    }

    var swiftSettings: SwiftSettings {
        var swift = SwiftSettings()
        if let version = settings["SWIFT_VERSION"] { swift.version = version.hasPrefix("6") ? "6" : "5" }
        swift.mainActor = settings["SWIFT_DEFAULT_ACTOR_ISOLATION"] == "MainActor"
        if settings["SWIFT_APPROACHABLE_CONCURRENCY"] == "YES" {
            swift.features = ["NonisolatedNonsendingByDefault", "InferIsolatedConformances"]
        }
        swift.conditions = (settings["SWIFT_ACTIVE_COMPILATION_CONDITIONS"] ?? "")
            .split(whereSeparator: { " \"".contains($0) }).map(String.init).filter { !$0.hasPrefix("$") }
        return swift
    }

    /// What Xcode would put in Info.plist: a file of the project's own, and keys made from build settings.
    func info(developmentLanguage: String?, base: URL) -> [String: Any] {
        let own = ["TARGET_NAME": name, "PRODUCT_NAME": name, "SRCROOT": base.path, "PROJECT_DIR": base.path]
        let values = own.merging(settings) { $1 }
        func expand(_ text: String, _ depth: Int = 0) -> String {
            guard depth < 8 else { return text }
            return text.replacing(/\$[({](\w+)(?::[\w=]+)*[)}]/) { expand(values[String($0.1)] ?? "", depth + 1) }
        }
        func expandAll(_ value: Any) -> Any? {
            switch value {
            case let text as String: expand(text)
            case let list as [Any]: list.compactMap(expandAll)
            case let map as [String: Any]: map.compactMapValues(expandAll)
            case is NSNumber: value
            default: nil  // JSON has no dates and no data
            }
        }
        var info: [String: Any] = [:]
        if let file = values["INFOPLIST_FILE"],
            let data = try? Data(contentsOf: base.appendingPathComponent(expand(file))),
            let content = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any]
        {
            info = expandAll(content) as? [String: Any] ?? [:]
        }
        for (key, value) in values where key.hasPrefix("INFOPLIST_KEY_") {
            info[String(key.dropFirst(14))] = expand(value)
        }
        let named = [
            "CFBundleName": "PRODUCT_NAME", "CFBundleIdentifier": "PRODUCT_BUNDLE_IDENTIFIER",
            "CFBundleShortVersionString": "MARKETING_VERSION", "CFBundleVersion": "CURRENT_PROJECT_VERSION",
        ]
        for (key, setting) in named where (info[key] as? String ?? "").isEmpty {
            info[key] = values[setting].map { expand($0) }
        }
        let language = info["CFBundleDevelopmentRegion"] as? String ?? ""
        if language.isEmpty { info["CFBundleDevelopmentRegion"] = developmentLanguage ?? "en" }
        return info
    }
}
