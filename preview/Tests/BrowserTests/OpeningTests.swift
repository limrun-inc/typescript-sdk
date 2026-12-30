import Foundation
import Testing
import Videos

@Suite struct OpeningTests {
    @Test func appsOpenAndSaveFiles() async throws {
        try await withApp("Tests/Apps/Opening") { page in
            let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            defer { try? FileManager.default.removeItem(at: folder) }
            func file(_ name: String, _ text: String) throws -> URL {
                let file = folder.appendingPathComponent(name)
                try Data(text.utf8).write(to: file)
                return file
            }
            try await page.waitFor("Nothing yet")

            // An SVG that says no size of its own is as sharp as the screen, however large it is shown.
            let picture = try #require(Picture(png: try await page.screenshot(scale: 1)))
            let row = try #require(
                (0..<picture.height).first { picture.color(x: picture.width / 2 - 100, y: $0)[0] < 15 })
            func color(_ x: Int) -> [UInt8] { picture.color(x: picture.width / 2 + x, y: row + 50) }
            #expect(color(-3)[2] > 240 && color(-3)[0] < 15, "\(color(-3))")
            #expect(color(3)[0] > 240 && color(3)[2] < 15, "\(color(3))")

            let texts = [try file("a.txt", "One"), try file("b.txt", "Two")]
            try await page.pick(texts) { try await page.tap("Open") }
            try await page.waitFor("a.txt: One, b.txt: Two")

            _ = try await page.evaluate(
                """
                URL.createObjectURL = (blob) => (blob.text().then((text) => (window.saved = text)), 'blob:none')
                HTMLAnchorElement.prototype.click = function () { window.savedName = this.download }
                """)
            try await page.tap("Save")
            try await page.waitFor("Saved Notes 1-2.txt")
            #expect(
                try await page.evaluate("window.savedName + ': ' + window.saved") as? String
                    == "Notes 1-2.txt: Written here"
            )

            try await page.pick([try file("c.json", "{}")]) { try await page.tap("Pick") }
            try await page.waitFor("Picked c.json")
        }
    }

    @Test func cryptoKitSealsAndSigns() async throws {
        try await withApp("Tests/Apps/Sealing.swift") { page in
            for line in Self.onAMac { try await page.waitFor(line) }
        }
    }
    /// What the same code says with Apple's CryptoKit on a Mac.
    private static let onAMac = [
        "Hash fa43ee5373a7f36d",
        "Public 07a37cbc142093c8",
        "Key a2bdae0abdc3d5f8",
        "ChaCha fa3cd8f331b4aa47655da7e9",
        "AES 63546d747030ced901e52768",
        "HMAC da69d878716804f4",
        "Opened Attack at dawn",
        "Broken opens: false",
        "Signer 79b5562e8fe654f9",
        "Signed: true",
    ]
}
