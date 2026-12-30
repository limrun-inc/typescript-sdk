import Foundation
import Testing

@testable import PreviewCompiler

@Suite struct StringTablesTests {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)

    private func read(_ path: String, _ text: String) throws -> [String: [String: StringTables.Texts]] {
        let file = folder.appendingPathComponent(path)
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try text.write(to: file, atomically: true, encoding: .utf8)
        var strings = StringTables()
        #expect(try strings.read(Resource(file), developmentLanguage: "en"))
        return strings.tables
    }

    @Test func readsStringsOfALanguage() throws {
        let tables = try read("fr.lproj/Errors.strings", "/* A comment */\n\"Oh no\" = \"Zut \\\"alors\\\"\";")
        #expect(tables["fr"]?["Errors"]?["Oh no"] as? String == "Zut \"alors\"")
    }

    @Test func baseIsTheDevelopmentLanguage() throws {
        #expect(try read("Base.lproj/Localizable.strings", "a = b;")["en"]?["Localizable"]?["a"] as? String == "b")
    }

    @Test func readsPluralsOfAStringsdict() throws {
        let tables = try read(
            "en.lproj/Localizable.stringsdict",
            """
            <?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>%d days</key><dict>
            <key>NSStringLocalizedFormatKey</key><string>In %#@days@</string>
            <key>days</key><dict><key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string>
            <key>NSStringFormatValueTypeKey</key><string>d</string>
            <key>one</key><string>%d day</string><key>other</key><string>%d days</string></dict></dict></dict></plist>
            """)
        let entry = try #require(tables["en"]?["Localizable"]?["%d days"] as? [String: Any])
        #expect(entry["format"] as? String == "In %#@days@")
        let variables = entry["vars"] as? [String: [String: [String: String]]]
        #expect(variables == ["days": ["forms": ["one": "%d day", "other": "%d days"]]])
    }

    @Test func readsAStringCatalog() throws {
        let tables = try read(
            "Localizable.xcstrings",
            """
            {"sourceLanguage": "en", "version": "1.0", "strings": {
              "Plain": {}, "Hello": {"localizations": {"fr": {"stringUnit": {"state": "translated", "value": "Bonjour"}}}},
              "%lld days": {"localizations": {"en": {"variations": {"plural": {
                "one": {"stringUnit": {"value": "%lld day"}}, "other": {"stringUnit": {"value": "%lld days"}}}}}}},
              "Tap": {"localizations": {"en": {"variations": {"device": {
                "mac": {"stringUnit": {"value": "Click"}}, "other": {"stringUnit": {"value": "Touch"}}}}}}},
              "%@ %lld": {"localizations": {"en": {"stringUnit": {"value": "%1$@ %#@n@"}, "substitutions": {"n": {
                "argNum": 2, "formatSpecifier": "lld", "variations": {"plural": {
                  "other": {"stringUnit": {"value": "%arg things"}}}}}}}}}
            }}
            """)
        #expect(tables["fr"]?["Localizable"]?.count == 1)
        let english = try #require(tables["en"]?["Localizable"])
        #expect(english["Plain"] == nil)
        #expect(
            english["%lld days"] as? [String: [String: String]] == [
                "plural": ["one": "%lld day", "other": "%lld days"]
            ])
        #expect(english["Tap"] as? String == "Touch")
        let variable = ((english["%@ %lld"] as? [String: Any])?["vars"] as? [String: [String: Any]])?["n"]
        #expect(variable?["arg"] as? Int == 2)
        #expect(variable?["forms"] as? [String: String] == ["other": "%arg things"])
    }
}
