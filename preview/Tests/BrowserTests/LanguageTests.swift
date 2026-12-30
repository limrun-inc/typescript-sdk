import Testing

/// The page loads what Foundation knows of a language only once the app needs it. See Scripts/split-languages.py.
@Suite struct LanguageTests {
    /// What the same code prints on macOS.
    static let expected = [
        "en_US: Tuesday, November 14, 2023, €1,234.50",
        "de_DE: Dienstag, 14. November 2023, 1.234,50\u{A0}€",
        "ja_JP: 2023年11月14日 火曜日, €1,234.50",
        "ar_EG: الثلاثاء، ١٤ نوفمبر، ٢٠٢٣, \u{200F}١٬٢٣٤٫٥٠\u{A0}€",
        "German in Japanese: ドイツ語",
        "Shift JIS: 日本",
        "Latin: Privet",
        "Swedish: [\"Apfel\", \"Zebra\", \"Ärger\"]",
    ]

    @Test func everyLanguageWorks() async throws {
        try await withApp("Tests/Apps/Languages.swift") { page in
            try await page.settle()
            let printed = await page.console
            for line in Self.expected { #expect(printed.contains(line), "\(line)") }
        }
    }
}
