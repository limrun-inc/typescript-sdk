import Foundation

/// What one build produced. `error` is nil when `app.wasm` is ready.
public struct BuildResult {
    public var warnings: [String] = []
    public var error: String?

    public init(warnings: [String] = [], error: String? = nil) {
        self.warnings = warnings
        self.error = error
    }
}

/// Compiles an app to WebAssembly and puts it next to the page that shows it.
public struct PreviewBuild {
    private let given: Project
    let toolchain: Toolchain
    let output: URL
    let optimize: Bool

    public init(_ project: Project, toolchain: Toolchain, output: URL, optimize: Bool) {
        given = project
        self.toolchain = toolchain
        self.output = output
        self.optimize = optimize
    }

    public func run() throws -> BuildResult {
        let files = FileManager.default
        let sourceFolder = workFolder.appendingPathComponent("src")
        try files.createDirectory(at: sourceFolder, withIntermediateDirectories: true)
        try files.createDirectory(at: output, withIntermediateDirectories: true)

        var graph = try PackageGraph(
            given.packages, resolvedPackages: given.resolvedPackages, standIns: given.standIns, toolchain: toolchain,
            folder: packageFolder)
        var project = given
        var imports = Set<String>()
        if let choice = given.packageTarget {
            let target = try graph.target(for: choice)
            project.show(target)
            imports = Set(target.dependencies)
        }
        try copyPage(title: project.name)
        // Which packages to build depends on what the sources import, and the sources are complete once those are built.
        let found = try PreparedSources(project.sources, in: sourceFolder).found
        imports.formUnion(found.imports)
        try graph.addEncryption(for: &imports, encrypts: found.encrypts, toolchain: toolchain)
        let targets = graph.buildOrder(for: imports)

        var assets = try AssetWriter(output)
        var bundles = try BundleWriter(output)
        let bundleName = project.bundleName
        let ownSymbols = try assets.add(project.resources, bundle: bundleName, ownColors: found.colors)
        try bundles.add(bundleName == nil ? project.resources : [], name: nil, info: project.info)
        if let bundleName { try bundles.add(project.resources, name: bundleName, info: project.info) }
        var symbols: [String: String] = [:]
        for target in targets where target.bundleName != nil {
            symbols[target.name] = try assets.add(target.resources, bundle: target.bundleName)
            let info = ["CFBundleName": target.bundleName!, "CFBundleDevelopmentRegion": target.developmentLanguage]
            try bundles.add(target.resources, name: target.bundleName, info: info)
        }
        var places = SourcePlaces(from: project.root)
        places.add(project.sources + targets.filter(\.isLocal).flatMap(\.sources))
        try places.write(to: output.appendingPathComponent("sources.json"))
        try assets.finish()
        try bundles.finish()
        let modules = try PackageBuild(
            toolchain: toolchain, folder: workFolder.appendingPathComponent("modules"), optimize: optimize
        ).run(targets, symbols: symbols)
        var warnings = Set(modules.flatMap(\.warnings))
        // A module that fails takes along every one that uses it, so only the first errors say something.
        let failed = Set(modules.filter { $0.error != nil }.map(\.target.name))
        let broken = modules.filter { $0.error != nil && failed.isDisjoint(with: $0.target.dependencies) }
        if !broken.isEmpty {
            let errors = broken.map { "The package \($0.target.package) does not build for the web.\n\($0.error!)" }
            let unavailable = graph.unavailable
            return BuildResult(
                warnings: warnings.sorted(),
                error: Diagnostics.explain(errors.joined(separator: "\n\n"), unavailable: unavailable))
        }

        let models = try project.resources.map(\.url).filter(Resource.isDataModel).map(DataModel.init)
        var sources = try PreparedSources(
            project.sources, in: sourceFolder, clashes: PackageBuild.clashes(of: modules), models: models)
        sources.addResources(symbols: ownSymbols, bundle: bundleName, in: sourceFolder)
        sources.addClasses(of: models, in: sourceFolder)
        try sources.addStart(shaders: ShaderFile(project)?.registration ?? "", models: models, in: sourceFolder)
        let wasm = workFolder.appendingPathComponent("app.wasm")
        let arguments = try toolchain.arguments(
            for: project, sources: sources.text.keys.sorted(), found: modules.flatMap(\.found),
            objects: modules.flatMap(\.objects),
            symbols: modules.reduce(into: sources.found.symbols) { $0.formUnion($1.symbols) }, output: wasm,
            optimize: optimize, keeping: optimize ? nil : workFolder.appendingPathComponent("objects"))
        let outcome = try SwiftCompile(toolchain: toolchain, folder: sourceFolder).run(&sources, arguments)
        warnings.formUnion(outcome.ignored.map(\.warning))
        if let log = outcome.log {
            let error = Diagnostics.readable(log, appleNames: toolchain.appleNames)
            return BuildResult(
                warnings: warnings.sorted(), error: Diagnostics.explain(error, unavailable: graph.unavailable))
        }
        try replace(output.appendingPathComponent("app.wasm"), with: wasm)
        return BuildResult(warnings: warnings.sorted())
    }

    /// One folder per app and mode, so switching between apps stays fast.
    private var workFolder: URL { Self.folder(given, toolchain, optimize ? "-r" : "") }
    /// Fetched packages are the same in both modes.
    private var packageFolder: URL { Self.folder(given, toolchain, "-packages") }

    private static func folder(_ project: Project, _ toolchain: Toolchain, _ suffix: String) -> URL {
        let hash = project.root.path.utf8.reduce(5381) { $0 &* 33 &+ Int($1) }
        let name = "\(project.name)-\(String(UInt(bitPattern: hash), radix: 36))\(suffix)"
        return toolchain.home.appendingPathComponent(".build/apps/" + name)
    }

    /// Deletes what builds of this app keep to be fast. Tests build apps that nobody builds again.
    func removeWork() {
        for folder in [workFolder, packageFolder] { try? FileManager.default.removeItem(at: folder) }
    }

    /// Folders outside the project whose files the app is made of, as of its last build.
    public static func packageFolders(of project: Project, toolchain: Toolchain) -> [URL] {
        PackageGraph.localFolders(savedIn: folder(project, toolchain, "-packages"))
    }

    // MARK: The page

    private func copyPage(title name: String) throws {
        for file in try FileManager.default.contentsOfDirectory(at: toolchain.web, includingPropertiesForKeys: nil) {
            try replace(output.appendingPathComponent(file.lastPathComponent), with: file)
        }
        try replace(
            output.appendingPathComponent("languages"), with: toolchain.runtime.appendingPathComponent("languages"))
        let page = output.appendingPathComponent("index.html")
        let title = name.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(
            of: "<", with: "&lt;")
        try String(contentsOf: page, encoding: .utf8)
            .replacingOccurrences(of: "<strong id=\"title\">", with: "<strong id=\"title\">" + title)
            .write(to: page, atomically: true, encoding: .utf8)
    }

    private func replace(_ target: URL, with file: URL) throws {
        try? FileManager.default.removeItem(at: target)
        try FileManager.default.copyItem(at: file, to: target)
    }
}
