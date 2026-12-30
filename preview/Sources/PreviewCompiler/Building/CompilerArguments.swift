import Foundation

extension Toolchain {
    /// What every Swift module of an app is compiled with.
    /// - Parameter found: Where packages' modules and headers are, as arguments.
    func arguments(module: String, settings: SwiftSettings, found: [String], optimize: Bool) throws -> [String] {
        let sdk = try wasmSDK()
        return [
            "-target", "wasm32-unknown-wasip1", "-sdk", sdk.path + "/WASI.sdk", "-resource-dir",
            sdk.path + "/swift.xctoolchain/usr/lib/swift_static",
            "-static-stdlib", "-parse-as-library",
            "-module-name", module, "-module-cache-path", moduleCache.path,
            "-I", runtime.path, "-I", moduleMaps.path, "-diagnostic-style", "llvm",
        ] + (optimize ? ["-Osize"] : ["-Onone", "-gline-tables-only"]) + found + settings.arguments
    }

    /// Lets the compiler find what it made of each file before.
    private func incremental(_ sources: [String], in folder: URL) throws -> [String] {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var map = ["": ["swift-dependencies": folder.path + "/module.swiftdeps"]]
        for source in sources {
            let place = folder.appendingPathComponent((source as NSString).lastPathComponent).path
            map[source] = [
                "object": place + ".o", "swift-dependencies": place + ".swiftdeps", "dependencies": place + ".d",
            ]
        }
        let file = folder.appendingPathComponent("files.json")
        try JSONEncoder().encode(map).write(to: file)
        let jobs = min(8, ProcessInfo.processInfo.activeProcessorCount)
        return ["-incremental", "-enable-batch-mode", "-j", "\(jobs)", "-output-file-map", file.path]
    }

    /// The complete `swiftc` command line that turns prepared sources into one WebAssembly file.
    /// - Parameter objects: What was compiled from packages.
    /// - Parameter symbols: Names that the app looks up while it runs, where they exist.
    /// - Parameter results: Where to keep the result of each file, so that an edit compiles only what it changes. Nil
    ///   compiles all files as one, which makes a smaller app.
    func arguments(
        for project: Project, sources: [String], found: [String], objects packages: [String],
        symbols: Set<String> = [], output: URL, optimize: Bool, keeping results: URL?
    ) throws -> [String] {
        let resources = try wasmSDK().path + "/swift.xctoolchain/usr/lib/swift_static"
        var arguments = try arguments(
            module: "PreviewedApp", settings: project.settings, found: found, optimize: optimize)
        arguments += try results.map { try incremental(sources, in: $0) } ?? ["-wmo"]
        if let package = project.packageIdentity { arguments += ["-package-name", package] }
        // Our module replaces parts of Foundation, so every file must see it, even one that never imports SwiftUI.
        arguments += ["-Xfrontend", "-import-module", "-Xfrontend", "SwiftUI"]
        arguments += ["-Xclang-linker", "-resource-dir", "-Xclang-linker", resources + "/clang"]
        arguments += ["-Xclang-linker", "-mexec-model=reactor"]
        let objects = runtime.appendingPathComponent("obj")
        // One folder per module.
        arguments += try FileManager.default.subpathsOfDirectory(atPath: objects.path)
            .filter { $0.hasSuffix(".o") }.sorted().map { objects.path + "/" + $0 }
        // The loader calls these. Keep them in step with Runtime/SwiftUI/Host/HostEvents.swift.
        for name in [
            "alloc", "free", "config", "frame", "tick", "redraw", "restart", "pointer", "pinch", "wheel", "event",
            "fetched",
            "inspect", "web", "page_at", "keep", "open",
        ] {
            arguments += ["-Xlinker", "--export=ui_" + name]
        }
        for name in ["__main_argc_argv", "main", "__main_void"] + symbols.sorted() {
            arguments += ["-Xlinker", "--export-if-defined=" + name]
        }
        for flag in ["--gc-sections", "-z", "stack-size=4194304"] { arguments += ["-Xlinker", flag] }
        // The names of functions and the lines tell where an app stopped, but make the file much larger.
        if optimize, ProcessInfo.processInfo.environment["SWIFTUI_WEB_SYMBOLS"] == nil {
            arguments += ["-Xlinker", "-s"]
        }
        return arguments + packages + sources + ["-o", output.path]
    }
}
