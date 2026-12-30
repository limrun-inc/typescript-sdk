import Foundation

extension Project {
    /// Reads a `project.pbxproj`, a property list in which every object has a number.
    mutating func readOldProject(_ file: URL, _ want: String?) throws {
        let data = try Data(contentsOf: file)
        guard let plist = try PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any],
            let objs = plist["objects"] as? [String: [String: Any]]
        else { throw Failure("Cannot read \(file.path)") }
        func s(_ id: Any?, _ k: String) -> String? { (id as? String).flatMap { objs[$0]?[k] as? String } }
        func list(_ id: Any?, _ k: String) -> [String] { (id as? String).flatMap { objs[$0]?[k] as? [String] } ?? [] }
        let project = plist["rootObject"]

        /// The configuration for debugging and its settings.
        func debugging(_ owner: Any?) -> (name: String?, settings: [String: String]) {
            let all = list(s(owner, "buildConfigurationList"), "buildConfigurations")
            guard let id = all.first(where: { s($0, "name") == "Debug" }) ?? all.first else { return (nil, [:]) }
            let settings = objs[id]?["buildSettings"] as? [String: Any] ?? [:]
            return (
                s(id, "name"), settings.compactMapValues { $0 as? String ?? ($0 as? [String])?.joined(separator: " ") }
            )
        }
        let ids = objs.filter { $0.value["isa"] as? String == "PBXNativeTarget" }.map(\.key)
        let targets = ids.map { id in
            let (configuration, own) = debugging(id)
            return XcodeTarget(
                name: s(id, "name") ?? "", isApp: s(id, "productType") == "com.apple.product-type.application",
                layers: [debugging(project).settings, own], configuration: configuration)
        }
        let index = try XcodeTarget.choice(of: targets, named: want)
        let t = ids[index]

        var parent: [String: String] = [:]
        for (id, o) in objs { for c in o["children"] as? [String] ?? [] { parent[c] = id } }
        let main = s(project, "mainGroup")
        let base = URL(fileURLWithPath: s(project, "projectDirPath") ?? "", relativeTo: root)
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
            } else {
                addFile(url(id).standardizedFileURL, isFolder: s(id, "lastKnownFileType") == "folder")
            }
        }
        for phase in list(t, "buildPhases")
        where ["PBXSourcesBuildPhase", "PBXResourcesBuildPhase"].contains(s(phase, "isa") ?? "") {
            for f in list(phase, "files") { if let r = s(f, "fileRef") { add(r) } }
        }
        let own = Set(list(t, "fileSystemSynchronizedGroups"))
        for (id, object) in objs.sorted(by: { $0.key < $1.key }) {
            switch object["isa"] as? String {
            case "PBXFileSystemSynchronizedRootGroup":
                let exceptions = list(id, "exceptions").filter { s($0, "target") == t }
                addFolder(
                    url(id).standardizedFileURL, isMember: own.contains(id),
                    exceptions: Set(exceptions.flatMap { list($0, "membershipExceptions") }),
                    whole: Set(list(id, "explicitFolders")))
            case "XCRemoteSwiftPackageReference":
                if let address = object["repositoryURL"] as? String,
                    let versions = PackageReference.requirement(object["requirement"] as? [String: String] ?? [:])
                {
                    addPackage(.remote(address, versions))
                }
            case "XCLocalSwiftPackageReference":
                if let path = object["relativePath"] as? String {
                    addPackage(.local(base.appendingPathComponent(path).standardizedFileURL))
                }
            case "PBXFileReference"
            where ["wrapper", "folder", "text"].contains(object["lastKnownFileType"] as? String):
                addPackage(ifAt: url(id).standardizedFileURL)
            default: break
            }
        }
        use(targets[index], developmentLanguage: s(project, "developmentRegion"), base: base)
    }
}
