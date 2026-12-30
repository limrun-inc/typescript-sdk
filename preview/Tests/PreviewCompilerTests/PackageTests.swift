import Foundation
import Testing

@testable import PreviewCompiler

/// Some of these run whole builds, so they need the runtime from Scripts/build.sh. None needs the network.
@Suite final class PackageTests {
    private var builds: [PreviewBuild] = []
    let toolchain = Toolchain(
        home: URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
            .deletingLastPathComponent())
    let folder = FileManager.default.temporaryDirectory.resolvingSymlinksInPath()
        .appendingPathComponent(UUID().uuidString)

    /// Swift Testing makes a new suite for every test, so this runs after each.
    deinit {
        for build in builds { build.removeWork() }
        try? FileManager.default.removeItem(at: folder)
    }

    private func write(_ path: String, _ text: String) throws {
        let file = folder.appendingPathComponent(path)
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try text.write(to: file, atomically: true, encoding: .utf8)
    }

    private func writePackage(_ targets: String) throws {
        try write(
            "Kit/Package.swift",
            """
            // swift-tools-version: 5.9
            import PackageDescription
            let package = Package(
                name: "Kit", products: [.library(name: "Kit", targets: ["Kit"])], targets: [\(targets)])
            """)
    }

    private func build(_ path: String = "", target: String? = nil) throws -> BuildResult {
        let build = try PreviewBuild(
            Project(folder.appendingPathComponent(path).path, target: target), toolchain: toolchain,
            output: folder.appendingPathComponent("dist"), optimize: false)
        builds.append(build)
        return try build.run()
    }

    @Test func readsAManifest() throws {
        let manifest = try PackageManifest(
            Data(
                #"""
                {"name": "Kit", "defaultLocalization": "fr", "toolsVersion": {"_version": "6.1.0"},
                 "products": [{"name": "KitUI", "targets": ["UI"]}],
                 "targets": [{"name": "UI", "type": "regular", "exclude": ["Old"],
                   "dependencies": [{"byName": ["Core", null]}, {"product": ["Deque", "collections", null, null]},
                     {"target": ["MacOnly", {"platformNames": ["macos"]}]}],
                   "resources": [{"path": "Files", "rule": {"copy": {}}}],
                   "settings": [{"tool": "swift", "kind": {"define": {"_0": "PHONE"}}, "condition": {"platformNames": ["ios"]}},
                     {"tool": "swift", "kind": {"define": {"_0": "FAST"}}, "condition": {"config": "release", "platformNames": []}},
                     {"tool": "swift", "kind": {"swiftLanguageMode": {"_0": "5"}}}]}]}
                """#.utf8))
        #expect(manifest.developmentLanguage == "fr")
        #expect(manifest.products == ["KitUI": ["UI"]])
        let target = manifest.targets[0]
        #expect(target.dependencies == ["Core", "Deque"])
        #expect(target.resources.first?.isCopied == true)
        #expect(target.settings.conditions == ["SWIFT_PACKAGE", "PHONE"])
        #expect(target.settings.version == "5")
    }

    @Test func writesVersionsAsAManifestDoes() {
        let requirement = PackageReference.requirement
        #expect(requirement(["kind": "upToNextMajorVersion", "minimumVersion": "1.2.0"]) == "from: \"1.2.0\"")
        #expect(requirement(["kind": "branch", "branch": "main"]) == "branch: \"main\"")
        #expect(
            requirement(["kind": "versionRange", "minimumVersion": "1.0.0", "maximumVersion": "1.5.0"])
                == "\"1.0.0\"..<\"1.5.0\"")
        #expect(requirement(["kind": "something new"]) == nil)
    }

    @Test func buildsSwiftAndCTargets() throws {
        try writePackage(
            """
            .target(name: "Kit", dependencies: ["CKit"], resources: [.copy("a.json")]), .target(name: "CKit")
            """)
        try write("Kit/Sources/CKit/kit.c", "int kit_answer(void) { return 42; }")
        try write("Kit/Sources/CKit/include/CKit.h", "int kit_answer(void);")
        try write("Kit/Sources/Kit/a.json", "{}")
        try write(
            "Kit/Sources/Kit/Kit.swift",
            """
            import CKit
            import Foundation
            public let answer = Int(kit_answer())
            public let file = Bundle.module.url(forResource: "a", withExtension: "json")
            """)
        try write("App.swift", "import Kit\nimport SwiftUI\n#Preview { Text(\"\\(answer) \\(file?.path ?? \"\")\") }")
        let first = try build()
        #expect(first.error == nil)
        let list = try String(contentsOf: folder.appendingPathComponent("dist/bundle.json"), encoding: .utf8)
        #expect(list.contains("Kit_Kit.bundle/a.json"))

        // A change in a package reaches the app.
        try write("Kit/Sources/Kit/Kit.swift", "public let number = 1")
        #expect(try build().error?.contains("cannot find 'answer' in scope") == true)
    }

    @Test func showsThePreviewsOfAPackage() throws {
        try writePackage(".target(name: \"Kit\", dependencies: [\"Core\"]), .target(name: \"Core\")")
        try write("Kit/Sources/Core/Core.swift", "package let word = \"core\"")
        try write("Kit/Sources/Kit/Kit.swift", "import Core\nimport SwiftUI\n#Preview { Text(word) }")
        #expect(try build("Kit").error == nil)
        #expect(throws: Failure.self) { try build("Kit", target: "Nothing") }
    }

    @Test func saysWhyAPackageCannotBeUsed() throws {
        try writePackage(".target(name: \"Kit\")")
        try write("Kit/Sources/Kit/Kit.m", "int a;")
        try write("Kit/Sources/Kit/include/Kit.h", "")
        try write("App.swift", "import Kit\nimport SwiftUI\n#Preview { Text(\"a\") }")
        #expect(
            try build().error?.contains("Kit is not available in the web preview: it is written in Objective-C") == true
        )
    }

    @Test func pointsAtErrorsInAPackage() throws {
        try writePackage(".target(name: \"Kit\")")
        try write("Kit/Sources/Kit/Kit.swift", "public let a: Int = \"\"")
        try write("App.swift", "import Kit\nimport SwiftUI\n#Preview { Text(\"a\") }")
        let error = try #require(try build().error)
        #expect(error.contains("The package Kit does not build for the web."))
        #expect(error.contains("Kit/Sources/Kit/Kit.swift:1:"))
    }
}
