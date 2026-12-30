/// The files of the app or of a package. The build puts them next to the page: see Web/loader/files.js.
///
/// This takes the place of Foundation's class, which expects the folders of an operating system.
public final class Bundle: @unchecked Sendable, Hashable, CustomStringConvertible {
    public static let main = Bundle(at: "/Main.app")
    public static var allBundles: [Bundle] { [main] }
    public static var allFrameworks: [Bundle] { [] }

    public let bundlePath: String
    private let info: [String: Any]
    /// The folders of languages, by the name of the language as the folder writes it.
    public let localizations: [String]
    public let developmentLocalization: String?

    private init(at path: String) {
        bundlePath = path
        info =
            FileManager.default.contents(atPath: path + "/Info.json").flatMap {
                try? JSONSerialization.jsonObject(with: $0) as? [String: Any]
            } ?? [:]
        let names = (try? FileManager.default.contentsOfDirectory(atPath: path)) ?? []
        let folders = names.filter { $0.hasSuffix(".lproj") }.map { String($0.dropLast(6)) }.sorted()
        developmentLocalization = info["CFBundleDevelopmentRegion"] as? String
        localizations = folders.isEmpty ? [developmentLocalization].compactMap { $0 } : folders
    }

    public convenience init?(path: String) {
        guard FileManager.default.fileExists(atPath: path) else { return nil }
        self.init(at: path.hasSuffix("/") ? String(path.dropLast()) : path)
    }
    public convenience init?(url: URL) { self.init(path: url.path) }
    /// Every class is part of the app, as in an app that links its packages.
    public convenience init(for type: AnyClass) { self.init(at: Bundle.main.bundlePath) }
    /// The bundle of a package. The build writes `Bundle.module` with it.
    public convenience init(_package name: String) { self.init(at: "/Main.app/\(name).bundle") }
    public convenience init?(identifier: String) {
        guard identifier == Bundle.main.bundleIdentifier else { return nil }
        self.init(at: Bundle.main.bundlePath)
    }

    public static func == (a: Bundle, b: Bundle) -> Bool { a.bundlePath == b.bundlePath }
    public func hash(into hasher: inout Hasher) { hasher.combine(bundlePath) }
    public var description: String { "Bundle <\(bundlePath)>" }

    public var bundleURL: URL { URL(fileURLWithPath: bundlePath, isDirectory: true) }
    public var resourcePath: String? { bundlePath }
    public var resourceURL: URL? { bundleURL }
    public var bundleIdentifier: String? { info["CFBundleIdentifier"] as? String }
    public var infoDictionary: [String: Any]? { info }
    public var localizedInfoDictionary: [String: Any]? { nil }
    public func object(forInfoDictionaryKey key: String) -> Any? { info[key] }
    public var isLoaded: Bool { true }
    @discardableResult public func load() -> Bool { true }

    /// Goes before the names of its images and colors: see AssetWriter in the compiler.
    var assetPrefix: String {
        bundlePath == Bundle.main.bundlePath ? "" : String(bundlePath.split(separator: "/").last ?? "") + ":"
    }

    // MARK: Finding files

    public func url(forResource name: String?, withExtension type: String?) -> URL? {
        url(forResource: name, withExtension: type, subdirectory: nil)
    }
    public func url(forResource name: String?, withExtension type: String?, subdirectory folder: String?) -> URL? {
        path(forResource: name, ofType: type, inDirectory: folder).map { URL(fileURLWithPath: $0) }
    }
    public func url(
        forResource name: String?, withExtension type: String?, subdirectory folder: String?, localization: String?
    ) -> URL? {
        path(forResource: name, ofType: type, inDirectory: folder, forLocalization: localization)
            .map { URL(fileURLWithPath: $0) }
    }
    public func path(forResource name: String?, ofType type: String?) -> String? {
        path(forResource: name, ofType: type, inDirectory: nil)
    }
    public func path(forResource name: String?, ofType type: String?, inDirectory folder: String?) -> String? {
        find(name, type, folder, [nil] + languages(for: Locale.preferredLanguages))
    }
    public func path(
        forResource name: String?, ofType type: String?, inDirectory folder: String?, forLocalization language: String?
    ) -> String? { find(name, type, folder, [nil, language]) }

    public func urls(forResourcesWithExtension type: String?, subdirectory folder: String?) -> [URL]? {
        paths(forResourcesOfType: type, inDirectory: folder).map { URL(fileURLWithPath: $0) }
    }
    public func paths(forResourcesOfType type: String?, inDirectory folder: String?) -> [String] {
        let places = [nil] + languages(for: Locale.preferredLanguages)
        return places.flatMap { language -> [String] in
            let place = self.place(folder, language)
            return ((try? FileManager.default.contentsOfDirectory(atPath: place)) ?? []).sorted()
                .filter { type == nil || type == "" || $0.hasSuffix("." + Self.bare(type!)) }.map { place + "/" + $0 }
        }
    }

    private static func bare(_ type: String) -> String { type.hasPrefix(".") ? String(type.dropFirst()) : type }
    private func place(_ folder: String?, _ language: String?) -> String {
        bundlePath + (language.map { "/\($0).lproj" } ?? "") + (folder.map { $0.isEmpty ? "" : "/" + $0 } ?? "")
    }
    private func find(_ name: String?, _ type: String?, _ folder: String?, _ languages: [String?]) -> String? {
        let ending = type.map { $0.isEmpty ? "" : "." + Self.bare($0) } ?? ""
        for language in languages {
            guard let name else {
                return paths(forResourcesOfType: type, inDirectory: folder).first
            }
            let path = place(folder, language) + "/" + name + ending
            if FileManager.default.fileExists(atPath: path) { return path }
        }
        return nil
    }

    // MARK: Languages

    public var preferredLocalizations: [String] { Array(languages(for: Locale.preferredLanguages).prefix(1)) }

    public static func preferredLocalizations(from available: [String]) -> [String] {
        preferredLocalizations(from: available, forPreferences: Locale.preferredLanguages)
    }
    public static func preferredLocalizations(from available: [String], forPreferences wanted: [String]?) -> [String] {
        let match = (wanted ?? Locale.preferredLanguages).lazy.compactMap { Self.match($0, available) }.first
        return (match ?? available.first).map { [$0] } ?? []
    }

    /// The best of the languages for one that a person reads. Regions may differ, scripts may not.
    private static func match(_ wanted: String, _ available: [String]) -> String? {
        func parts(_ name: String) -> (language: String, script: String, region: String) {
            let full = Locale.Language(identifier: name.replacingOccurrences(of: "_", with: "-")).maximalIdentifier
            let list = full.split(separator: "-").map(String.init)
            return (list.first ?? name, list.count > 1 ? list[1] : "", list.count > 2 ? list[2] : "")
        }
        let written = wanted.replacingOccurrences(of: "_", with: "-")
        if available.contains(written) { return written }
        let want = parts(wanted)
        let close = available.filter { parts($0).language == want.language && parts($0).script == want.script }
        return close.first { parts($0).region == want.region } ?? close.first { !$0.contains("-") } ?? close.first
    }

    nonisolated(unsafe) private var found: [[String]: [String]] = [:]

    /// The one language whose texts to show, then the development language, whose files stand in for missing ones.
    func languages(for wanted: [String]) -> [String] {
        if let known = found[wanted] { return known }
        let match = wanted.lazy.compactMap { Self.match($0, self.localizations) }.first
        var list = [match].compactMap { $0 }
        if let own = developmentLocalization, localizations.contains(own), own != match { list.append(own) }
        if list.isEmpty { list = Array(localizations.prefix(1)) }
        found[wanted] = list
        return list
    }

    // MARK: Texts

    nonisolated(unsafe) private var tables: [String: [String: LocalizedText]] = [:]

    /// The texts of one table. A bundle opened at the folder of a language has them at its top.
    private func texts(_ table: String, _ language: String?) -> [String: LocalizedText] {
        let path = place(nil, language) + "/\(table).strings"
        if let known = tables[path] { return known }
        let content = FileManager.default.contents(atPath: path).flatMap {
            try? JSONSerialization.jsonObject(with: $0) as? [String: Any]
        }
        let texts = (content ?? [:]).compactMapValues(LocalizedText.init)
        tables[path] = texts
        return texts
    }

    /// Looks a text up in the language of a locale, or in the app's.
    func text(_ key: String, table: String?, for locale: Locale?) -> (text: LocalizedText, language: String)? {
        let table = table.flatMap { $0.isEmpty ? nil : $0 } ?? "Localizable"
        if bundlePath.hasSuffix(".lproj") {
            let language = bundlePath.split(separator: "/").last!.dropLast(6)
            return texts(table, nil)[key].map { ($0, String(language)) }
        }
        let wanted = locale.map { [$0.identifier] } ?? Locale.preferredLanguages
        guard let language = languages(for: wanted).first else { return nil }
        return texts(table, language)[key].map { ($0, language) }
    }

    public func localizedString(forKey key: String, value: String?, table: String?) -> String {
        guard let found = text(key, table: table, for: nil) else {
            return value.flatMap { $0.isEmpty ? nil : $0 } ?? key
        }
        return found.text.format(language: found.language)
    }
}
