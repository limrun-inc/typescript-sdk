import Foundation

extension Project {
    /// Reads one target of an Xcode project: its files, Swift version, isolation and build conditions.
    mutating func readXcode(_ proj: URL, _ want: String?) throws {
        let data = try Data(contentsOf: proj.appendingPathComponent("project.pbxproj"))
        guard let plist = try PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any],
            let objs = plist["objects"] as? [String: [String: Any]]
        else { throw Failure("Cannot read \(proj.path)") }
        func s(_ id: Any?, _ k: String) -> String? { (id as? String).flatMap { objs[$0]?[k] as? String } }
        func list(_ id: Any?, _ k: String) -> [String] { (id as? String).flatMap { objs[$0]?[k] as? [String] } ?? [] }
        /// Whether a target is for iPhones, by its own settings or else the project's.
        func isForPhones(_ target: String) -> Bool {
            func setting(_ key: String) -> String? {
                for owner in [target, plist["rootObject"] as? String] {
                    for configuration in list(s(owner, "buildConfigurationList"), "buildConfigurations") {
                        let settings = objs[configuration]?["buildSettings"] as? [String: Any]
                        if let value = settings?[key] as? String { return value }
                    }
                }
                return nil
            }
            guard let sdk = setting("SDKROOT"), sdk != "auto" else {
                return setting("SUPPORTED_PLATFORMS")?.contains("iphoneos") ?? true
            }
            return sdk.hasPrefix("iphone")
        }
        let targets = objs.filter { $0.value["isa"] as? String == "PBXNativeTarget" }.map {
            (
                id: $0.key, name: $0.value["name"] as? String ?? "",
                app: ($0.value["productType"] as? String) == "com.apple.product-type.application"
            )
        }.sorted { $0.name < $1.name }
        guard
            let t = want != nil
                ? targets.first(where: { $0.name == want })
                : targets.first(where: { $0.app && isForPhones($0.id) }) ?? targets.first(where: \.app)
                    ?? targets.first
        else {
            throw Failure(
                want.map { "No target named \($0). Targets: \(targets.map(\.name).joined(separator: ", "))" }
                    ?? "The project has no targets")
        }
        name = t.name
        var parent: [String: String] = [:]
        for (id, o) in objs { for c in o["children"] as? [String] ?? [] { parent[c] = id } }
        let main = s(plist["rootObject"], "mainGroup")
        let base = URL(fileURLWithPath: s(plist["rootObject"], "projectDirPath") ?? "", relativeTo: root)
        func url(_ id: String) -> URL {
            let p = s(id, "path")
            switch s(id, "sourceTree") {
            case "<absolute>": return URL(fileURLWithPath: p ?? "/")
            case "SOURCE_ROOT": return base.appendingPathComponent(p ?? "")
            default:
                let up = id == main ? base : parent[id].map(url) ?? base
                return p.map { up.appendingPathComponent($0) } ?? up
            }
        }
        func add(_ id: String) {
            if s(id, "isa") == "PBXVariantGroup" {
                // One file in several languages.
                for child in list(id, "children") { add(child) }
                return
            }
            let u = url(id).standardizedFileURL
            if u.pathExtension == "swift" {
                sources.append(u)
            } else if s(id, "lastKnownFileType") == "folder" {
                resources.append(Resource(copying: u))
            } else if !Resource.isForBuilding(u), FileManager.default.fileExists(atPath: u.path) {
                resources.append(Resource(u))
            }
        }
        for phase in list(t.id, "buildPhases")
        where ["PBXSourcesBuildPhase", "PBXResourcesBuildPhase"].contains(s(phase, "isa") ?? "") {
            for f in list(phase, "files") { if let r = s(f, "fileRef") { add(r) } }
        }
        for g in list(t.id, "fileSystemSynchronizedGroups") {
            let out = Set(
                list(g, "exceptions").filter { s($0, "target") == t.id }.flatMap { list($0, "membershipExceptions") })
            let dir = url(g).standardizedFileURL
            let whole = list(g, "explicitFolders")
            addFiles(dir) { f in
                let path = String(f.path.dropFirst(dir.path.count + 1))
                return !out.contains(path) && !whole.contains(path)
            }
            resources += whole.map { Resource(copying: dir.appendingPathComponent($0)) }
        }
        for (id, object) in objs.sorted(by: { $0.key < $1.key }) {
            let package: PackageReference
            switch object["isa"] as? String {
            case "XCRemoteSwiftPackageReference":
                guard let address = object["repositoryURL"] as? String,
                    let requirement = PackageReference.requirement(object["requirement"] as? [String: String] ?? [:])
                else { continue }
                package = .remote(address, requirement)
            case "XCLocalSwiftPackageReference":
                guard let path = object["relativePath"] as? String else { continue }
                package = .local(base.appendingPathComponent(path).standardizedFileURL)
            case "PBXFileReference":
                // Before Xcode 15 a package on disk was only a folder in the project.
                let folder = url(id).standardizedFileURL
                guard ["wrapper", "folder", "text"].contains(object["lastKnownFileType"] as? String),
                    FileManager.default.fileExists(atPath: folder.path + "/Package.swift")
                else { continue }
                package = .local(folder)
            default: continue
            }
            if !packages.contains(package) { packages.append(package) }
        }
        let workspaces =
            [proj.appendingPathComponent("project.xcworkspace")]
            + ((try? FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: nil)) ?? []).filter {
                $0.pathExtension == "xcworkspace"
            }
        resolvedPackages = workspaces.map { $0.appendingPathComponent("xcshareddata/swiftpm/Package.resolved") }
            .first { FileManager.default.fileExists(atPath: $0.path) }

        // Target settings override project settings.
        var values = ["TARGET_NAME": t.name, "PRODUCT_NAME": t.name, "SRCROOT": base.path, "PROJECT_DIR": base.path]
        for owner in [plist["rootObject"] as? String, t.id] {
            let confs = list(s(owner, "buildConfigurationList"), "buildConfigurations")
            guard let c = confs.first(where: { s($0, "name") == "Debug" }) ?? confs.first,
                let b = objs[c]?["buildSettings"] as? [String: Any]
            else { continue }
            for case let (key, value as String) in b { values[key] = value }
            if let v = b["SWIFT_VERSION"] as? String { settings.version = v.hasPrefix("6") ? "6" : "5" }
            if let v = b["SWIFT_DEFAULT_ACTOR_ISOLATION"] as? String { settings.mainActor = v == "MainActor" }
            if let v = b["SWIFT_APPROACHABLE_CONCURRENCY"] as? String, v == "YES" {
                settings.features = ["NonisolatedNonsendingByDefault", "InferIsolatedConformances"]
            }
            if let v = (b["SWIFT_ACTIVE_COMPILATION_CONDITIONS"] as? String)
                ?? (b["SWIFT_ACTIVE_COMPILATION_CONDITIONS"] as? [String])?.joined(separator: " ")
            {
                settings.conditions = v.split(whereSeparator: { " \"".contains($0) }).map(String.init).filter {
                    !$0.hasPrefix("$")
                }
            }
        }
        sources = Array(Set(sources)).sorted { $0.path < $1.path }
        resources = Array(Set(resources)).sorted { ($0.path, $0.url.path) < ($1.path, $1.url.path) }
        info = Self.info(values, developmentLanguage: s(plist["rootObject"], "developmentRegion"), base: base)
    }

    /// What Xcode would put in Info.plist: a file of the project's own, and keys made from build settings.
    private static func info(_ values: [String: String], developmentLanguage: String?, base: URL) -> [String: Any] {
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
