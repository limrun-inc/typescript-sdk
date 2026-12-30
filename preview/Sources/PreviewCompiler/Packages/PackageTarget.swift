import Foundation

/// One target of a package, which becomes one module.
struct PackageTarget {
    var name: String
    var package: String
    /// The name of the package's folder, which decides what `package` access reaches.
    var identity: String
    var developmentLanguage: String
    /// Whether the package is on this Mac for someone to work on, and not fetched.
    var isLocal: Bool
    /// The folder of the package.
    var root: URL
    var sources: [URL] = []
    var cSources: [URL] = []
    var resources: [Resource] = []
    var settings: SwiftSettings
    /// The folder with the headers that others may include.
    var headers: URL
    var cArguments: [String]
    /// Names of the modules it uses, directly.
    var dependencies: [String]

    var bundleName: String? { resources.isEmpty ? nil : "\(package)_\(name)" }
    var isC: Bool { sources.isEmpty }
    /// It uses keys or ciphers of CryptoKit.
    var encrypts: Bool {
        sources.contains { (try? String(contentsOf: $0, encoding: .utf8)).map(Encryption.isUsed) ?? false }
    }

    init?(_ target: PackageManifest.Target, of manifest: PackageManifest, at root: URL, identity: String, isLocal: Bool)
    {
        let files = FileManager.default
        func isFolder(_ url: URL) -> Bool {
            var isFolder: ObjCBool = false
            return files.fileExists(atPath: url.path, isDirectory: &isFolder) && isFolder.boolValue
        }
        let usual = ["Sources", "Source", "src", "srcs"].map { root.appendingPathComponent($0) }
        let folder =
            target.path.map { $0.isEmpty ? root : root.appendingPathComponent($0) }
            ?? usual.map { $0.appendingPathComponent(target.name) }.first(where: isFolder)
            // A package with one target may leave out the target's folder.
            ?? usual.first(where: isFolder)
        guard let folder else { return nil }
        name = Self.moduleName(target.name)
        package = manifest.name
        self.identity = identity
        developmentLanguage = manifest.developmentLanguage
        self.isLocal = isLocal
        self.root = root
        settings = target.settings
        settings.isDebug = isLocal
        headers = folder.appendingPathComponent(target.headers)
        cArguments =
            target.cArguments + target.headerFolders.map { "-I" + folder.appendingPathComponent($0).path }
        dependencies = []

        func isIn(_ path: String, _ places: [String]) -> Bool {
            places.contains { place in
                let place = place.hasPrefix("./") ? String(place.dropFirst(2)) : place
                let trimmed = place.hasSuffix("/") ? String(place.dropLast()) : place
                return trimmed == "." || trimmed.isEmpty || path == trimmed || path.hasPrefix(trimmed + "/")
            }
        }
        func walk(_ directory: URL, _ prefix: String) {
            for name in ((try? files.contentsOfDirectory(atPath: directory.path)) ?? []).sorted() {
                let (file, path) = (directory.appendingPathComponent(name), prefix + name)
                if name.hasPrefix(".") || isIn(path, target.exclude) { continue }
                if let rule = target.resources.first(where: { isIn(path, [$0.path]) }) {
                    if rule.isCopied {
                        resources.append(Resource(copying: file))
                        continue
                    }
                    if !isFolder(file) || file.pathExtension == "xcassets" {
                        if !["storyboard", "xib", "xcdatamodeld"].contains(file.pathExtension) {
                            resources.append(Resource(file))
                        }
                        continue
                    }
                } else if ["xcassets", "xcstrings", "strings", "stringsdict", "metal"].contains(file.pathExtension) {
                    // Xcode knows what to do with these without being told.
                    resources.append(Resource(file))
                    continue
                }
                if isFolder(file) {
                    if file.pathExtension != "docc" { walk(file, path + "/") }
                    continue
                }
                guard target.sources.map({ isIn(path, $0) }) ?? true else { continue }
                switch file.pathExtension {
                case "swift": sources.append(file)
                case "c", "cc", "cpp", "cxx", "m", "mm": cSources.append(file)
                default: break
                }
            }
        }
        walk(folder, "")
    }

    /// Characters that a module's name cannot have become underscores.
    static func moduleName(_ target: String) -> String {
        String(target.map { $0.isLetter || $0.isNumber || $0 == "_" ? $0 : "_" })
    }
}
