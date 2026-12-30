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
}
