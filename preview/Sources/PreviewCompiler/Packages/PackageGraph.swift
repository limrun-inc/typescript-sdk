import Foundation

/// Every package an app may use, fetched and read.
struct PackageGraph {
    /// Targets by module name.
    private(set) var targets: [String: PackageTarget] = [:]
    /// Modules that cannot be built for the web, each with the reason.
    private(set) var unavailable: [String: String] = [:]

    /// One package on disk. What Swift says about it is kept between builds, since asking takes a second.
    private struct Entry: Codable {
        var identity: String
        var folder: URL
        var isLocal: Bool
        var description: Data
    }
    private struct Saved: Codable {
        var key: String
        var entries: [Entry]
        /// The manifests on this Mac, whose changes make the rest out of date.
        var manifests: [URL]
    }

    /// - Parameter folder: Where to keep what is fetched.
    /// - Parameter resolvedPackages: The versions Xcode chose, if it did.
    /// - Parameter standIns: The package whose modules win over those of the same name in others.
    init(
        _ packages: [PackageReference], resolvedPackages: URL? = nil, standIns: URL? = nil, toolchain: Toolchain,
        folder: URL
    ) throws {
        if packages.isEmpty, standIns == nil { return }
        let files = FileManager.default
        try files.createDirectory(at: folder.appendingPathComponent("Sources/All"), withIntermediateDirectories: true)
        // Swift fetches packages for a package, so this one stands in for the app.
        let manifest = """
            // swift-tools-version: 5.9
            import PackageDescription
            let package = Package(name: "All", dependencies: [
            \(packages.map { "    " + $0.declaration + "," }.joined(separator: "\n"))
            ], targets: [.target(name: "All")])

            """
        let resolved = resolvedPackages.flatMap { try? Data(contentsOf: $0) } ?? Data()
        let saved = (try? Data(contentsOf: folder.appendingPathComponent("graph.json"))).flatMap {
            try? JSONDecoder().decode(Saved.self, from: $0)
        }
        func key(_ manifests: [URL]) -> String {
            manifest + resolved.base64EncodedString() + (standIns?.path ?? "")
                + manifests.map { (try? String(contentsOf: $0, encoding: .utf8)) ?? "" }.joined()
        }
        if let saved, saved.key == key(saved.manifests) {
            try read(saved.entries, standIns: standIns)
            return
        }

        try manifest.write(to: folder.appendingPathComponent("Package.swift"), atomically: true, encoding: .utf8)
        try "".write(to: folder.appendingPathComponent("Sources/All/All.swift"), atomically: true, encoding: .utf8)
        if !resolved.isEmpty { try resolved.write(to: folder.appendingPathComponent("Package.resolved")) }
        print("Fetching packages")
        let entries = try Self.fetch(toolchain, folder, standIns: standIns)
        let manifests = entries.filter(\.isLocal).map { $0.folder.appendingPathComponent("Package.swift") }
        try JSONEncoder().encode(Saved(key: key(manifests), entries: entries, manifests: manifests))
            .write(to: folder.appendingPathComponent("graph.json"))
        try read(entries, standIns: standIns)
    }

    /// Folders of packages on this Mac, as of the last build. A change in them should rebuild the app.
    static func localFolders(savedIn folder: URL) -> [URL] {
        guard let data = try? Data(contentsOf: folder.appendingPathComponent("graph.json")),
            let saved = try? JSONDecoder().decode(Saved.self, from: data)
        else { return [] }
        return saved.entries.filter(\.isLocal).map(\.folder)
    }

    private static func fetch(_ toolchain: Toolchain, _ folder: URL, standIns: URL?) throws -> [Entry] {
        func ask(_ question: [String], at place: URL) throws -> Data {
            let scratch = folder.appendingPathComponent("build").path
            let answer = try toolchain.runPackage(
                ["--package-path", place.path, "--scratch-path", scratch] + question)
            if answer.status != 0 {
                throw Failure("Cannot fetch the app's packages.\n" + String(decoding: answer.errors, as: UTF8.self))
            }
            return answer.output
        }
        let output = try ask(["show-dependencies", "--format", "json"], at: folder)
        // Notes about progress come before the answer.
        let start = output.firstIndex(of: UInt8(ascii: "{")) ?? output.startIndex
        let root = try JSONSerialization.jsonObject(with: output[start...]) as? [String: Any] ?? [:]
        var found: [String: (path: String, isLocal: Bool)] = [:]
        func visit(_ package: [String: Any]) {
            for dependency in package["dependencies"] as? [[String: Any]] ?? [] {
                guard let identity = dependency["identity"] as? String, let path = dependency["path"] as? String else {
                    continue
                }
                found[identity] = (path, dependency["url"] as? String == path)
                visit(dependency)
            }
        }
        visit(root)
        // Swift allows no two targets of one name, so it must not see this package next to those it replaces.
        if let standIns { found[standIns.lastPathComponent.lowercased()] = (standIns.path, true) }
        return try concurrently(found.sorted { $0.key < $1.key }) { identity, place in
            let folder = URL(fileURLWithPath: place.path)
            return Entry(
                identity: identity, folder: folder, isLocal: place.isLocal,
                description: try ask(["dump-package"], at: folder))
        }
    }

    /// The targets that modules need, each after the ones it uses.
    func buildOrder(for modules: Set<String>) -> [PackageTarget] {
        var order: [PackageTarget] = []
        var seen = Set<String>()
        func take(_ name: String) {
            guard let target = targets[name], seen.insert(name).inserted else { return }
            for dependency in target.dependencies { take(dependency) }
            order.append(target)
        }
        for name in modules.sorted() { take(name) }
        return order
    }

    /// Gives the targets that encrypt the package that does it, unless the app has it already.
    /// - Parameter encrypts: Whether the app itself does.
    mutating func addEncryption(for modules: inout Set<String>, encrypts: Bool, toolchain: Toolchain) throws {
        let users = buildOrder(for: modules).filter { $0.name != Encryption.module && $0.encrypts }
        if users.isEmpty, !encrypts { return }
        if targets[Encryption.module] == nil {
            // Every app can share what is fetched for one.
            let folder = toolchain.home.appendingPathComponent(".build/apps/CryptoKit-packages")
            let own = try PackageGraph([Encryption.package], toolchain: toolchain, folder: folder)
            targets.merge(own.targets) { old, _ in old }
        }
        for user in users { targets[user.name]?.dependencies.append(Encryption.module) }
        if encrypts { modules.insert(Encryption.module) }
    }

    /// The target of an opened package that the preview shows.
    func target(for choice: PackageTargetChoice) throws -> PackageTarget {
        let own = targets.values.filter { $0.root.path == choice.folder.path && !$0.isC }.sorted { $0.name < $1.name }
        if let name = choice.name {
            if let target = own.first(where: { $0.name == PackageTarget.moduleName(name) }) { return target }
            throw Failure("No target named \(name). Targets: \(own.map(\.name).joined(separator: ", "))")
        }
        let shown = own.first { target in
            target.sources.contains { file in
                (try? String(contentsOf: file, encoding: .utf8))?.contains(/#Preview|PreviewProvider|@main/) == true
            }
        }
        guard let shown else { throw Failure("No target of this package has a `#Preview` to show.") }
        return shown
    }

    /// - Parameter standIns: The package whose modules win over those of the same name in others.
    private mutating func read(_ entries: [Entry], standIns: URL?) throws {
        let isStandIn = { (entry: Entry) in entry.folder.standardizedFileURL.path == standIns?.path }
        let entries = entries.filter { !isStandIn($0) } + entries.filter(isStandIn)
        var manifests: [(entry: Entry, manifest: PackageManifest)] = []
        var products: [String: [String]] = [:]
        for entry in entries {
            let manifest = try PackageManifest(entry.description)
            manifests.append((entry, manifest))
            products.merge(manifest.products) { old, _ in old }
        }
        for (entry, manifest) in manifests {
            let own = Set(manifest.targets.map(\.name))
            for target in manifest.targets where !["test", "plugin"].contains(target.kind) {
                let module = PackageTarget.moduleName(target.name)
                let reason: String? =
                    switch target.kind {
                    case "macro": "it is a macro, which the web preview cannot run yet"
                    case "binary": "it comes compiled for Apple's systems, without its source"
                    case "system": "it is a library of the operating system"
                    default: nil
                    }
                if let reason {
                    unavailable[module] = reason
                    continue
                }
                guard
                    var built = PackageTarget(
                        target, of: manifest, at: entry.folder, identity: entry.identity, isLocal: entry.isLocal)
                else { continue }
                if built.cSources.contains(where: { $0.pathExtension.hasPrefix("m") }) {
                    unavailable[module] = "it is written in Objective-C"
                    continue
                }
                built.dependencies = target.dependencies.flatMap { own.contains($0) ? [$0] : products[$0] ?? [] }
                    .map(PackageTarget.moduleName)
                targets[module] = built
                unavailable[module] = nil
            }
        }
    }
}

/// Runs work for every element at the same time, as far as the machine has cores.
func concurrently<Element, Result>(_ elements: [Element], _ work: @escaping (Element) throws -> Result) throws
    -> [Result]
{
    nonisolated(unsafe) var results = [Swift.Result<Result, any Error>?](repeating: nil, count: elements.count)
    nonisolated(unsafe) let (elements, work) = (elements, work)
    let lock = NSLock()
    DispatchQueue.concurrentPerform(iterations: elements.count) { index in
        let result = Swift.Result { try work(elements[index]) }
        lock.withLock { results[index] = result }
    }
    return try results.map { try $0!.get() }
}
