import Foundation

/// Writes the files of the app's bundle, and of its packages' bundles inside it, next to the page.
/// `Web/loader/files.js` shows them to the app as files.
struct BundleWriter {
    private let folder: URL
    private let output: URL
    private var languages = Set<String>()

    init(_ output: URL) throws {
        self.output = output
        folder = output.appendingPathComponent("bundle")
        try? FileManager.default.removeItem(at: folder)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    }

    /// - Parameter name: The name of a package's bundle, or nil for the app's own.
    mutating func add(_ resources: [Resource], name: String?, info: [String: Any]) throws {
        let files = FileManager.default
        let bundle = try name.map { try place($0 + ".bundle", in: folder) } ?? folder
        try files.createDirectory(at: bundle, withIntermediateDirectories: true)
        func write(_ content: Any, _ path: String) throws {
            let file = try place(path, in: bundle)
            try files.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
            try JSONSerialization.data(withJSONObject: content, options: .sortedKeys).write(to: file)
        }
        let developmentLanguage = info["CFBundleDevelopmentRegion"] as? String ?? "en"
        try write(info, "Info.json")
        var strings = StringTables()
        for resource in resources where !["xcassets", "metal"].contains(resource.url.pathExtension) {
            if try strings.read(resource, developmentLanguage: developmentLanguage) { continue }
            if Resource.isDataModel(resource.url) {
                // The start of the app has the model. The file only lets the app find its place.
                let name = resource.url.deletingPathExtension().lastPathComponent + ".momd"
                try Data().write(to: bundle.appendingPathComponent(name))
                continue
            }
            let target = try place(resource.path, in: bundle)
            try files.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
            // Two files of the same name are an error in Xcode. Here the first one stays.
            if files.fileExists(atPath: resource.url.path), !files.fileExists(atPath: target.path) {
                try files.copyItem(at: resource.url, to: target)
            }
        }
        for (language, tables) in strings.tables {
            if name == nil { languages.insert(language) }
            for (table, texts) in tables { try write(texts, "\(language).lproj/\(table).strings") }
        }
    }

    /// Names come from packages and projects, and nothing may be written beside the bundle.
    private func place(_ path: String, in bundle: URL) throws -> URL {
        guard !path.split(separator: "/").contains("..") else {
            throw Failure("\(path) is outside of the app's bundle")
        }
        return bundle.appendingPathComponent(path)
    }

    func finish() throws {
        var list: [[Any]] = []
        for path in try FileManager.default.subpathsOfDirectory(atPath: folder.path).sorted() {
            let attributes = try FileManager.default.attributesOfItem(atPath: folder.path + "/" + path)
            if attributes[.type] as? FileAttributeType == .typeDirectory || path.hasSuffix(".DS_Store") { continue }
            list.append([path, attributes[.size] as? Int ?? 0])
        }
        let content: [String: Any] = ["files": list, "languages": languages.sorted()]
        try JSONSerialization.data(withJSONObject: content, options: [.sortedKeys, .withoutEscapingSlashes]).write(
            to: output.appendingPathComponent("bundle.json"))
    }
}
