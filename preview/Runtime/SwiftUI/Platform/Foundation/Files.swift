// Foundation leaves these out on WebAssembly. The page has the same folders as an iOS app: see Web/loader/files.js.

extension URL {
    public static var homeDirectory: URL { URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true) }
    public static var documentsDirectory: URL { homeDirectory.appendingPathComponent("Documents", isDirectory: true) }
    public static var libraryDirectory: URL { homeDirectory.appendingPathComponent("Library", isDirectory: true) }
    public static var cachesDirectory: URL { libraryDirectory.appendingPathComponent("Caches", isDirectory: true) }
    public static var applicationSupportDirectory: URL {
        libraryDirectory.appendingPathComponent("Application Support", isDirectory: true)
    }
    public static var temporaryDirectory: URL { FileManager.default.temporaryDirectory }
    /// Nothing guards files in the page.
    public func startAccessingSecurityScopedResource() -> Bool { true }
    public func stopAccessingSecurityScopedResource() {}
}

extension Data.WritingOptions {
    /// Nothing can interrupt the app while it writes, so every file is written whole.
    public static var atomic: Data.WritingOptions { [] }
    public static var completeFileProtection: Data.WritingOptions { [] }
}

extension Locale {
    /// The languages the browser asks for, best first.
    public static let preferredLanguages: [String] = (Host.ask("languages") ?? "en-US").components(separatedBy: ",")

    /// The language the app shows, as spoken where the person is. An app without German shows English with the
    /// formats of Germany: "en_DE".
    public static let current: Locale = {
        let language = Bundle.main.preferredLocalizations.first ?? "en"
        let region = Host.ask("region") ?? "US"
        let hasRegion = language.components(separatedBy: "-").dropFirst().contains { $0.count == 2 }
        return Locale(identifier: language.replacingOccurrences(of: "-", with: "_") + (hasRegion ? "" : "_" + region))
    }()
    public static var autoupdatingCurrent: Locale { current }
}

extension FileManager {
    /// The folder that an app shares with its widgets and other parts.
    public func containerURL(forSecurityApplicationGroupIdentifier group: String) -> URL? {
        let folder = URL.homeDirectory.appendingPathComponent("Shared/AppGroup/" + group, isDirectory: true)
        try? createDirectory(at: folder, withIntermediateDirectories: true)
        return folder
    }
}
extension URL {
    /// The files of a preview are all there.
    public func checkPromisedItemIsReachable() throws -> Bool { try checkResourceIsReachable() }
}
