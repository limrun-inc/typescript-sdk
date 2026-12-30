import Foundation

/// The sources, resources and settings of one app.
public struct Project {
    public internal(set) var name: String
    var root: URL
    public internal(set) var sources: [URL] = []
    public internal(set) var resources: [Resource] = []
    var settings = SwiftSettings()
    /// Swift packages the app may use.
    var packages: [PackageReference] = []
    /// The package whose targets replace modules that cannot run on the web.
    var standIns: URL?
    /// Set when the folder is itself a package. Then the app is the previews of one of its targets.
    var packageTarget: PackageTargetChoice?
    var packageIdentity: String?
    /// Set when resources are in a package's bundle and not in the app's own.
    var bundleName: String?
    /// The versions Xcode chose for packages, if it did.
    var resolvedPackages: URL?
    /// What the app finds in `Bundle.main.infoDictionary`.
    var info: [String: Any] = [:]

    /// - Parameter standIns: The folder of a package whose targets replace modules that cannot run on the web.
    public init(_ path: String, target: String?, standIns: String? = nil) throws {
        try self.init(path, target: target)
        guard let standIns else { return }
        let folder = URL(fileURLWithPath: standIns).standardizedFileURL
        guard FileManager.default.fileExists(atPath: folder.path + "/Package.swift") else {
            throw Failure("No Package.swift in \(folder.path), the folder of stand-ins")
        }
        self.standIns = folder
    }

    private init(_ path: String, target: String?) throws {
        let u = URL(fileURLWithPath: path).standardizedFileURL
        var isDir: ObjCBool = false
        guard FileManager.default.fileExists(atPath: u.path, isDirectory: &isDir) else {
            throw Failure("Nothing at \(u.path)")
        }
        name = u.deletingPathExtension().lastPathComponent
        root = u
        if !isDir.boolValue {
            sources = [u]
            root = u.deletingLastPathComponent()
            return
        }
        let proj =
            u.pathExtension == "xcodeproj"
            ? u
            : try FileManager.default.contentsOfDirectory(at: u, includingPropertiesForKeys: nil).filter {
                $0.pathExtension == "xcodeproj"
            }.sorted { $0.path < $1.path }.first
        if let proj {
            root = proj.deletingLastPathComponent()
            try readXcode(proj, target)
        } else if FileManager.default.fileExists(atPath: u.path + "/Package.swift") {
            packages = [.local(u)]
            packageTarget = PackageTargetChoice(folder: u, name: target)
        } else {
            addFiles(u) { _ in true }
        }
        let defaults = [
            "CFBundleName": name, "CFBundleIdentifier": "com.example." + name, "CFBundleShortVersionString": "1.0",
            "CFBundleVersion": "1", "CFBundleDevelopmentRegion": "en",
        ]
        info.merge(defaults) { old, _ in old }
        if sources.isEmpty, packageTarget == nil { throw Failure("No Swift files found in \(u.path)") }
    }

    /// Makes one target of an opened package the app.
    mutating func show(_ target: PackageTarget) {
        name = target.name
        sources = target.sources
        resources = target.resources
        settings = target.settings
        info["CFBundleName"] = target.name
        info["CFBundleDevelopmentRegion"] = target.developmentLanguage
        packageIdentity = target.identity
        bundleName = target.bundleName
    }

    /// Adds every source and resource below a folder, leaving out tests, packages and build output.
    mutating func addFiles(_ dir: URL, _ keep: (URL) -> Bool) {
        let skip: Set<String> = [
            "build", "DerivedData", "Pods", "node_modules", "Carthage", "dist",
        ]
        // By name, because a listing follows links: what is in /tmp would come from /private/tmp.
        for n in ((try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? []).sorted()
        where !n.hasPrefix(".") {
            let f = dir.appendingPathComponent(n)
            guard keep(f) else { continue }
            let folder = (try? f.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) ?? false
            if folder, f.pathExtension == "xcassets" || Resource.isDataModel(f) {
                resources.append(Resource(f))
            } else if folder, FileManager.default.fileExists(atPath: f.path + "/Package.swift") {
                if !packages.contains(.local(f.standardizedFileURL)) { packages.append(.local(f.standardizedFileURL)) }
            } else if folder {
                if !skip.contains(n), !n.hasSuffix("Tests"), f.pathExtension != "xcodeproj" { addFiles(f, keep) }
            } else if f.pathExtension == "swift" {
                sources.append(f)
            } else if !Resource.isForBuilding(f) {
                resources.append(Resource(f))
            }
        }
    }
}
