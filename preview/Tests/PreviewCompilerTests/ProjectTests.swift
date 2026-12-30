import Foundation
import Testing

@testable import PreviewCompiler

/// Reads the Xcode project of an example.
@Suite struct ProjectTests {
    let examples = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
        .deletingLastPathComponent().appendingPathComponent("Examples")

    @Test func readsAnXcodeProject() throws {
        let folder = examples.appendingPathComponent("Phrasebook/Phrasebook")
        let project = try Project(folder.path, target: nil)
        #expect(project.name == "Phrasebook")
        #expect(project.sources.map(\.lastPathComponent) == ["PhrasebookApp.swift"])
        #expect(project.resources.map(\.path) == ["Localizable.xcstrings", "en.lproj/about.txt", "fr.lproj/about.txt"])
        #expect(project.packages == [.local(folder.appendingPathComponent("PhraseKit").standardizedFileURL)])
        #expect(project.info["CFBundleShortVersionString"] as? String == "1.2")
        #expect(project.info["CFBundleName"] as? String == "Phrasebook")
        #expect(project.info["CFBundleIdentifier"] as? String == "com.example.swiftuiweb.Phrasebook")
    }

    /// A project often has an app for the watch or the Mac too, which may come first.
    @Test func picksTheAppForPhones() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        let project = folder.appendingPathComponent("Clock.xcodeproj")
        try FileManager.default.createDirectory(at: project, withIntermediateDirectories: true)
        try "".write(to: folder.appendingPathComponent("App.swift"), atomically: true, encoding: .utf8)
        func target(_ name: String, _ sdk: String) -> String {
            """
            \(name) = { isa = PBXNativeTarget; name = \(name); buildConfigurationList = \(name)List;
                productType = "com.apple.product-type.application"; buildPhases = (Code); };
            \(name)List = { buildConfigurations = (\(name)Debug); };
            \(name)Debug = { name = Debug; buildSettings = { SDKROOT = \(sdk); }; };
            """
        }
        let objects = target("Desk", "macosx") + target("Phone", "iphoneos") + target("Alarm", "watchos")
        try """
        { objects = { Root = { mainGroup = Main; }; Main = { children = (); };
        Code = { isa = PBXSourcesBuildPhase; files = (Entry); }; Entry = { fileRef = File; };
        File = { isa = PBXFileReference; path = App.swift; sourceTree = SOURCE_ROOT; }; \(objects) }; rootObject = Root; }
        """.write(to: project.appendingPathComponent("project.pbxproj"), atomically: true, encoding: .utf8)
        #expect(try Project(project.path, target: nil).name == "Phone")
    }

    /// Xcode writes new projects as JSON. A file there says which targets use it.
    @Test func readsAJSONProject() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        let project = folder.appendingPathComponent("Trips.xcodeproj")
        try FileManager.default.createDirectory(at: project, withIntermediateDirectories: true)
        for path in [
            "App/Trips.swift", "App/Old.swift", "App/Guides/oslo.txt", "Widget/Widget.swift", "Widget/Shared.swift",
            "Code/Model.swift", "Code/Tool.swift", "Code/fr.lproj/names.txt",
        ] {
            let file = folder.appendingPathComponent(path)
            try FileManager.default.createDirectory(
                at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
            try "".write(to: file, atomically: true, encoding: .utf8)
        }
        try """
        { "default-configuration": "Release", "configurations": ["Debug", "Release"],
          "localizations": { "development": "nb" },
          "packages": [
            { "kind": "remote", "repository": "https://example.com/Maps", "version": { "up-to-next-major-version": "2.1.0" } },
            { "kind": "local", "path": "Kit" },
          ],
          "files": [
            { "kind": "folder", "path": "App", "target-membership": ["Trips"], "opaque-folders": ["Guides"],
              "membership-exceptions": [{ "target": "Trips", "exclusions": ["Old.swift"] }] },
            { "kind": "folder", "path": "Widget", "target-membership": ["Widget"],
              "membership-exceptions": [{ "target": "Trips", "inclusions": ["Shared.swift"] }] },
            { "kind": "group", "path": "Code", "children": [
              { "path": "Model.swift", "target-membership": ["Trips/compile-sources", "Widget/compile-sources"] },
              { "path": "Tool.swift", "target-membership": ["Widget/compile-sources"] },
              { "kind": "variant-group", "name": "names.txt", "target-membership": ["Trips/resources"],
                "children": [{ "name": "fr", "path": "fr.lproj/names.txt" }] },
            ] },
          ],
          "targets": [
            { "name": "Trips", "product-type": "application", "build-phases": ["compile-sources", "resources"],
              "id": "000000000000000000000001",
              "build-settings": { "MARKETING_VERSION": "3.4", "SWIFT_VERSION": "6.0",
                "SWIFT_ACTIVE_COMPILATION_CONDITIONS[config=Debug]": "DEBUG BETA $(inherited)",
                "SWIFT_ACTIVE_COMPILATION_CONDITIONS[config=Release]": "STORE",
                "INFOPLIST_KEY_UIStatusBarStyle[sdk=iphonesimulator*]": "UIStatusBarStyleLightContent",
                "INFOPLIST_KEY_NSHumanReadableCopyright[sdk=macosx*]": "Nobody" } },
            { "name": "Widget", "product-type": "app-extension", "build-phases": ["compile-sources"],
              "id": "000000000000000000000002" },
          ],
          "build-settings": { "SDKROOT": "auto", "SUPPORTED_PLATFORMS": "iphoneos iphonesimulator" },
        }
        """.write(to: project.appendingPathComponent("project.xcproj"), atomically: true, encoding: .utf8)
        let trips = try Project(project.path, target: nil)
        #expect(trips.name == "Trips")
        #expect(
            trips.sources.map(\.lastPathComponent) == ["Trips.swift", "Model.swift", "Shared.swift"])
        #expect(trips.resources.map(\.path) == ["Guides", "fr.lproj/names.txt"])
        #expect(
            trips.packages == [
                .remote("https://example.com/Maps", "from: \"2.1.0\""), .local(folder.appendingPathComponent("Kit")),
            ])
        #expect(trips.settings.version == "6")
        #expect(trips.settings.conditions == ["DEBUG", "BETA"])
        #expect(trips.info["CFBundleShortVersionString"] as? String == "3.4")
        #expect(trips.info["CFBundleDevelopmentRegion"] as? String == "nb")
        #expect(trips.info["UIStatusBarStyle"] as? String == "UIStatusBarStyleLightContent")
        #expect(trips.info["NSHumanReadableCopyright"] == nil)
    }
}
