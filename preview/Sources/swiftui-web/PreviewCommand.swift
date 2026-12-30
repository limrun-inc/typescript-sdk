import Foundation
import PreviewCompiler
import PreviewServer

struct PreviewCommand {
    let arguments: Arguments
    let toolchain: Toolchain

    /// Builds once and prints what happened.
    func build(to output: URL, optimize: Bool) -> BuildResult {
        let start = Date()
        do {
            let project = try Project(arguments.project, target: arguments.target, standIns: arguments.standIns)
            let result = try PreviewBuild(project, toolchain: toolchain, output: output, optimize: optimize).run()
            for warning in result.warnings { print("warning: " + warning) }
            if let error = result.error {
                print(error + "\nThe build failed.")
                return result
            }
            let wasm = output.appendingPathComponent("app.wasm").path
            let size = (try? FileManager.default.attributesOfItem(atPath: wasm)[.size] as? Int) ?? 0
            let seconds = Date().timeIntervalSince(start)
            print(String(format: "Built %@ in %.1f s (%.1f MB)", project.name, seconds, Double(size) / 1e6))
            return result
        } catch {
            print(error)
            return BuildResult(error: "\(error)")
        }
    }

    /// Serves the preview and rebuilds it whenever a file changes. Never returns.
    func serve() throws {
        if let running = RunningServers(toolchain).show(arguments.project) {
            // Two servers would build in the same place, and both follow the files anyway.
            print("This app is already shown at \(running.address)")
            if arguments.has("--open") { try open(running.address) }
            return
        }
        var port = arguments.port ?? 5180
        while true {
            do { try serve(at: port) } catch Server.PortProblem.isTaken where arguments.port == nil && port < 5280 {
                port += 1
            }
        }
    }

    private func serve(at port: UInt16) throws -> Never {
        let output = toolchain.home.appendingPathComponent(".build/serve-\(port)")
        let address = "http://localhost:\(port)"
        var hidden: HiddenBrowser?
        let places = CrashPlaces(output.appendingPathComponent("app.wasm"), toolchain: toolchain)
        let server = try Server(output, port: port, lines: { (try? places.lines(at: $0)) ?? [] }) {
            hidden = try HiddenBrowser(showing: address + "/?hidden", profile: output.appendingPathExtension("chrome"))
        }
        defer { withExtendedLifetime(hidden) {} }
        var last = watchedFiles()
        func rebuild(opensPage: Bool = false) {
            let files = last
            server.tellBuilding { watchedFiles() == files }
            let result = build(to: output, optimize: false)
            server.tell(error: result.error, warnings: result.warnings, opensPage: opensPage)
        }
        // Commands may come at once: the server lets them wait for the first build.
        server.tellBuilding()
        try RunningServers(toolchain).add(port: port, project: arguments.project)
        rebuild(opensPage: arguments.has("--open"))
        print("Showing the preview at \(address)")
        if arguments.has("--open") { try open(address) }
        while true {
            let watcher = FolderWatcher(folders(of: last))
            var now = watchedFiles()
            while now == last {
                watcher.wait()
                now = watchedFiles()
            }
            last = now
            rebuild()
        }
    }

    private func open(_ address: String) throws {
        _ = try Process.run(URL(fileURLWithPath: "/usr/bin/open"), arguments: [address])
    }

    /// The folders with these files, without those inside another one.
    private func folders(of files: [String: Date]) -> [String] {
        var folders: [String] = []
        for folder in Set(files.keys.map { ($0 as NSString).deletingLastPathComponent }).sorted()
        where !folders.contains(where: { (folder + "/").hasPrefix($0 + "/") }) {
            folders.append(folder)
        }
        return folders
    }

    /// Every file whose change should rebuild the app, with its modification time.
    private func watchedFiles() -> [String: Date] {
        guard let project = try? Project(arguments.project, target: arguments.target, standIns: arguments.standIns)
        else {
            return [:]
        }
        var times: [String: Date] = [:]
        func add(_ file: URL) {
            // The output of a command is often kept in the app's folder, even that of this one.
            if SavedFile.isOne(file) || file.pathExtension == "log" { return }
            let attributes = try? FileManager.default.attributesOfItem(atPath: file.path)
            times[file.path] = attributes?[.modificationDate] as? Date ?? .distantPast
        }
        func addAll(in folder: URL) {
            let files = FileManager.default.enumerator(at: folder, includingPropertiesForKeys: nil)
            for case let file as URL in files ?? .init() where file.pathExtension != "svg" { add(file) }
        }
        // Working on the runtime or the page should refresh the preview as well.
        add(toolchain.runtime.appendingPathComponent("stamp"))
        addAll(in: toolchain.home.appendingPathComponent("Web"))
        for file in project.sources + project.resources.map(\.url) {
            add(file)
            // A catalog, or a folder that is bundled as it is.
            if file.hasDirectoryPath || file.pathExtension == "xcassets" { addAll(in: file) }
        }
        for folder in PreviewBuild.packageFolders(of: project, toolchain: toolchain) {
            let files = FileManager.default.enumerator(
                at: folder, includingPropertiesForKeys: nil, options: .skipsHiddenFiles)
            for case let file as URL in files ?? .init() { add(file) }
        }
        return times
    }
}
