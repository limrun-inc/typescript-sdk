import SwiftUI

/// Prints what Foundation knows of languages that the app never mentions in its project.
@main struct LanguagesApp: App {
    var body: some Scene { WindowGroup { Text("Languages").onAppear(perform: printAll) } }

    private func printAll() {
        let day = Date(timeIntervalSince1970: 1_700_000_000)
        for name in ["en_US", "de_DE", "ja_JP", "ar_EG"] {
            let locale = Locale(identifier: name)
            var style = Date.FormatStyle(date: .complete, time: .omitted, locale: locale)
            style.timeZone = .gmt
            print("\(name): \(day.formatted(style)), \(1234.5.formatted(.currency(code: "EUR").locale(locale)))")
        }
        print("German in Japanese: \(Locale(identifier: "ja").localizedString(forLanguageCode: "de") ?? "-")")
        print("Shift JIS: \(String(data: Data([0x93, 0xFA, 0x96, 0x7B]), encoding: .shiftJIS) ?? "-")")
        print("Latin: \("Привет".applyingTransform(.toLatin, reverse: false) ?? "-")")
        let names = ["Zebra", "Ärger", "Apfel"]
        print("Swedish: \(names.sorted { $0.compare($1, locale: Locale(identifier: "sv")) == .orderedAscending })")
    }
}
