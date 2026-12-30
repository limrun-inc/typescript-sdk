import Foundation
import Testing
import Videos

/// The sizes and times are those of iOS 27.2: see Specs/Images/SymbolEffects.md and Specs/Text/ChangingText.md.
@Suite struct ChangingTests {
    @Test func symbolsAndNumbersChangeAsOnIOS() async throws {
        try await withApp("Tests/Apps/ChangingSymbols.swift") { page in
            var places: [String: CGPoint] = [:]
            let corner = try await page.corner()
            for name in ["Bounce", "Pulse", "Replace", "Scale", "Disappear"] {
                let place = try await page.place(ofLabel: name)
                places[name] = CGPoint(x: place.x - corner.x, y: place.y - corner.y)
            }
            var picture = try #require(try await Picture(png: page.screenshot(scale: 1 / Browser.scale)))
            func ink(_ x: Int, _ y: Int) -> Int { 255 - Int(picture.color(x: x, y: y)[0]) }
            /// How wide the symbol is, measured through its middle.
            func width(_ name: String) throws -> Double {
                let place = try #require(places[name])
                return Double((-45...45).filter { ink(Int(place.x) + $0, Int(place.y)) > 40 }.count)
            }
            func strength(_ name: String) throws -> Double {
                let place = try #require(places[name])
                return Double(ink(Int(place.x), Int(place.y))) / 255
            }
            func see(after milliseconds: Double) async throws {
                try await page.advance(milliseconds: milliseconds)
                picture = try #require(try await Picture(png: page.screenshot(scale: 1 / Browser.scale)))
            }
            let full = try width("Bounce")
            #expect(try await page.texts().contains("$1,299"))
            try await page.tap("Change")

            try await see(after: 150)
            #expect(try abs(width("Bounce") / full - 1.25) < 0.05)
            #expect(try width("Replace") / full < 0.65)
            #expect(try strength("Disappear") < 0.05)
            try await see(after: 220)
            #expect(try abs(width("Bounce") / full - 0.905) < 0.05)
            try await see(after: 555)
            #expect(try abs(width("Bounce") / full - 1) < 0.03)
            #expect(try abs(width("Scale") / full - 1.25) < 0.05)
            #expect(try abs(strength("Pulse") - 0.31) < 0.04)
            for text in ["88888", "$1,305", "12 items"] { #expect(try await page.texts().contains(text)) }
        }
    }
}
