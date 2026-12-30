import Foundation
import Testing

@testable import PreviewCompiler

/// Runs whole builds, so it needs the runtime from Scripts/build.sh.
@Suite final class BuildTests {
    private var builds: [PreviewBuild] = []
    let home = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
        .deletingLastPathComponent()
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)

    /// Swift Testing makes a new suite for every test, so this runs after each.
    deinit {
        for build in builds { build.removeWork() }
        try? FileManager.default.removeItem(at: folder)
    }

    private func run(_ file: URL) throws -> BuildResult {
        let build = try PreviewBuild(
            Project(file.path, target: nil), toolchain: Toolchain(home: home), output: folder.appending(path: "out"),
            optimize: false)
        builds.append(build)
        return try build.run()
    }

    private func build(_ body: String) throws -> BuildResult {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appending(path: "App.swift")
        let source = "import SwiftUI\n@main struct T: App { var body: some Scene { WindowGroup {\n\(body)\n} } }\n"
        try source.write(to: file, atomically: true, encoding: .utf8)
        return try run(file)
    }

    @Test func buildsAnApp() throws {
        let result = try build("Text(\"Hi\").bold()")
        #expect(result.error == nil)
        #expect(result.warnings.isEmpty)
        let wasm = try Data(contentsOf: folder.appending(path: "out/app.wasm"))
        #expect(wasm.prefix(4) == Data([0, 0x61, 0x73, 0x6D]))
    }

    @Test func warnsAboutModifiersThatDoNothing() throws {
        let result = try build("Text(\"Hi\")\n.allowsTightening(true)")
        #expect(result.error == nil)
        #expect(result.warnings.count == 1)
        #expect(result.warnings.first?.contains("App.swift:4: .allowsTightening is not supported yet") == true)
    }

    @Test func leavesOutModifiersTheRuntimeLacks() throws {
        let result = try build("Text(\"Hi\")\n.digitalCrownAccessory(.hidden)")
        #expect(result.error == nil)
        #expect(result.warnings.first?.contains("App.swift:4: .digitalCrownAccessory") == true)
    }

    @Test func reportsErrorsInTheUsersFile() throws {
        let result = try build("Text(5)")
        #expect(result.error?.contains("App.swift:3:") == true)
    }

    @Test func namesMissingFrameworks() throws {
        let file = folder.appending(path: "App.swift")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try "import SceneKit\nimport SwiftUI\n#Preview { Text(\"a\") }\n".write(
            to: file, atomically: true, encoding: .utf8)
        let result = try run(file)
        #expect(result.error?.contains("SceneKit is not available in the web preview") == true)
    }
}
