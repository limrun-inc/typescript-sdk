import CryptoKit
import Foundation

/// Compiles the packages an app uses, each target into one module. Unchanged ones stay from the last build.
struct PackageBuild {
    let toolchain: Toolchain
    /// Where prepared sources, modules and objects are kept.
    let folder: URL
    let optimize: Bool

    /// What one target became.
    struct Module {
        var target: PackageTarget
        /// What a compiler needs to find the module.
        var found: [String] = []
        var objects: [String] = []
        /// Changes whenever something in the target, or in one that it uses, does.
        var print = ""
        var warnings: [String] = []
        /// Public types that share their name with one of Apple's.
        var clashes: [String: String] = [:]
        /// Names that its code looks up while it runs.
        var symbols = Set<String>()
        var error: String?
    }

    /// - Parameter targets: Each after the ones it uses.
    /// - Parameter symbols: Swift for the images and colors of a target, by its name.
    func run(_ targets: [PackageTarget], symbols: [String: String]) throws -> [Module] {
        var built: [String: Module] = [:]
        var waiting = targets
        while !waiting.isEmpty {
            // Everything whose needs are met can be compiled at the same time.
            let left = Set(waiting.map(\.name))
            let ready = waiting.filter { left.isDisjoint(with: $0.dependencies) }
            if ready.isEmpty {
                throw Failure("Packages use each other in a circle: \(left.sorted().joined(separator: ", "))")
            }
            let done = try concurrently(ready) { [built] target in
                var needs: [Module] = []
                var seen = Set<String>()
                func add(_ name: String) {
                    guard seen.insert(name).inserted, let module = built[name] else { return }
                    needs.append(module)
                    module.target.dependencies.forEach(add)
                }
                target.dependencies.forEach(add)
                return try module(target, needs, symbols[target.name] ?? "")
            }
            for module in done { built[module.target.name] = module }
            waiting.removeAll { target in ready.contains { $0.name == target.name } }
        }
        return targets.compactMap { built[$0.name] }
    }

    static func clashes(of modules: [Module]) -> [String: [String: String]] {
        Dictionary(
            modules.filter { !$0.clashes.isEmpty }.map { ($0.target.name, $0.clashes) }, uniquingKeysWith: { a, _ in a }
        )
    }

    private struct Saved: Codable {
        var print: String
        var warnings: [String]
        var objects: [String]
        var clashes: [String: String]
        var symbols: Set<String>
    }

    private func module(_ target: PackageTarget, _ needs: [Module], _ symbols: String) throws -> Module {
        let place = folder.appendingPathComponent(target.name)
        try FileManager.default.createDirectory(at: place, withIntermediateDirectories: true)
        var module = Module(target: target)
        module.found = try target.isC ? headers(of: target, in: place) : ["-I", place.path]
        module.print = try fingerprint(target, needs, symbols)
        let record = place.appendingPathComponent("built.json")
        if let data = try? Data(contentsOf: record), let saved = try? JSONDecoder().decode(Saved.self, from: data),
            saved.print == module.print
        {
            module.warnings = saved.warnings
            module.objects = saved.objects
            module.clashes = saved.clashes
            module.symbols = saved.symbols
            return module
        }
        try? FileManager.default.removeItem(at: record)
        if target.isC {
            try compileC(&module, needs, in: place)
        } else {
            try compileSwift(&module, needs, symbols, in: place)
        }
        if module.error == nil {
            let saved = Saved(
                print: module.print, warnings: module.warnings, objects: module.objects, clashes: module.clashes,
                symbols: module.symbols)
            try JSONEncoder().encode(saved).write(to: record)
        }
        return module
    }

    private func compileSwift(_ module: inout Module, _ needs: [Module], _ symbols: String, in place: URL) throws {
        let target = module.target
        let sourceFolder = place.appendingPathComponent("src")
        func prepare(isIOS: Bool) throws -> PreparedSources {
            var sources = try PreparedSources(
                target.sources, in: sourceFolder, isIOS: isIOS, clashes: Self.clashes(of: needs))
            sources.addResources(symbols: symbols, bundle: target.bundleName, in: sourceFolder)
            return sources
        }
        // A package without a user interface often runs on many systems and has the right code for this one. Others
        // have to believe that this is iOS. If one way fails, the other may work.
        var sources = try prepare(isIOS: true)
        let hasViews = !sources.found.imports.isDisjoint(with: ["SwiftUI", "UIKit"])
        if !hasViews { sources = try prepare(isIOS: false) }
        let object = place.appendingPathComponent(target.name + ".o").path
        let arguments =
            try toolchain.arguments(
                module: target.name, settings: target.settings, found: needs.flatMap(\.found), optimize: optimize)
            + ["-wmo", "-package-name", target.identity, "-suppress-warnings", "-emit-module", "-emit-module-path"]
            + [place.appendingPathComponent(target.name + ".swiftmodule").path, "-c", "-o", object]
            + sources.text.keys.sorted()
        let compile = SwiftCompile(toolchain: toolchain, folder: sourceFolder)
        var outcome = try compile.run(&sources, arguments)
        if let log = outcome.log {
            var others = try prepare(isIOS: !hasViews)
            let second = try compile.run(&others, arguments)
            if second.log == nil, hasViews {
                let reason = Diagnostics.readable(log, appleNames: toolchain.appleNames)
                module.warnings.append(
                    "\(target.package) does not build as iOS code yet, so the preview uses its code for other systems:\n"
                        + reason)
            }
            // When both fail, what iOS code lacks says the most.
            if second.log == nil || !hasViews { (sources, outcome) = (others, second) }
        }
        module.objects = [object]
        let ours = toolchain.names("public-types.txt")
        module.clashes = sources.found.publicTypes.filter { ours.contains($0.key) }
        module.symbols = sources.found.symbols
        module.error = outcome.log.map {
            Diagnostics.readable($0, appleNames: toolchain.appleNames)
        }
        if target.isLocal {
            module.warnings += outcome.ignored.map(\.warning)
        } else if !outcome.ignored.isEmpty {
            // Nobody changes a fetched package, so where it does this is of no use.
            let names = Set(outcome.ignored.map { "." + $0.name }).sorted().joined(separator: ", ")
            module.warnings += ["\(target.package) uses \(names), not supported yet, so the preview ignores that"]
        }
    }

    // MARK: C

    /// Tells the compiler what a C target offers. Without a module map of its own it is every header.
    private func headers(of target: PackageTarget, in place: URL) throws -> [String] {
        var map = target.headers.appendingPathComponent("module.modulemap")
        if !FileManager.default.fileExists(atPath: map.path) {
            let main = target.headers.appendingPathComponent(target.name + ".h")
            let covers =
                FileManager.default.fileExists(atPath: main.path)
                ? "umbrella header \"\(main.path)\"" : "umbrella \"\(target.headers.path)\""
            map = place.appendingPathComponent("module.modulemap")
            let text = "module \(target.name) {\n    \(covers)\n    export *\n}\n"
            // Compilers check the time of a module map, so an unchanged one must stay.
            if (try? String(contentsOf: map, encoding: .utf8)) != text {
                try text.write(to: map, atomically: true, encoding: .utf8)
            }
        }
        return ["-Xcc", "-fmodule-map-file=" + map.path, "-Xcc", "-I" + target.headers.path]
    }

    private func compileC(_ module: inout Module, _ needs: [Module], in place: URL) throws {
        let target = module.target
        let sdk = try toolchain.wasmSDK().path
        let common =
            [
                "--target=wasm32-unknown-wasip1", "--sysroot=" + sdk + "/WASI.sdk", "-resource-dir",
                sdk + "/swift.xctoolchain/usr/lib/swift_static/clang", "-O2", "-w", "-DSWIFT_PACKAGE=1",
                "-ffunction-sections", "-fdata-sections", "-I" + target.headers.path,
            ] + (target.isLocal ? ["-DDEBUG=1"] : ["-DNDEBUG=1"])
            + needs.filter(\.target.isC).map { "-I" + $0.target.headers.path } + target.cArguments
        let results = try concurrently(Array(target.cSources.enumerated())) { index, file in
            let object = place.appendingPathComponent("\(index)_\(file.lastPathComponent).o").path
            let isCPlusPlus = file.pathExtension != "c"
            let flags = isCPlusPlus ? ["-std=c++20", "-fno-exceptions"] : []
            let result = try toolchain.run(common + flags + ["-c", file.path, "-o", object], with: toolchain.clang)
            return (object: object, error: result.status == 0 ? nil : result.output)
        }
        module.objects = results.map(\.object)
        let errors = results.compactMap(\.error)
        if !errors.isEmpty { module.error = Diagnostics.readable(errors.joined(), appleNames: []) }
    }

    // MARK: What changed

    private func fingerprint(_ target: PackageTarget, _ needs: [Module], _ symbols: String) throws -> String {
        var hash = SHA256()
        func add(_ text: String) { hash.update(data: Data((text + "\n").utf8)) }
        func add(_ file: URL) {
            let attributes = try? FileManager.default.attributesOfItem(atPath: file.path)
            let time = (attributes?[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0
            add("\(file.path) \(attributes?[.size] as? Int ?? 0) \(time)")
        }
        add(symbols)
        add(target.bundleName ?? "")
        add(target.settings.arguments.joined(separator: " "))
        add(target.cArguments.joined(separator: " "))
        for need in needs { add(need.print) }
        for file in target.sources + target.cSources { add(file) }
        if target.isC {
            let files = FileManager.default.enumerator(at: target.headers, includingPropertiesForKeys: nil)
            for case let file as URL in files ?? .init() { add(file) }
        }
        // The runtime, and this program, which decides how sources are rewritten.
        add(toolchain.runtime.appendingPathComponent("stamp"))
        if let program = Bundle.main.executableURL?.resolvingSymlinksInPath() { add(program) }
        return hash.finalize().map { String(format: "%02x", $0) }.joined()
    }
}
