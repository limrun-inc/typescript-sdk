import Foundation
import Testing

/// How gestures go together, as in Specs/Interaction/Gestures.md.
@Suite struct GestureTests {
    @Test func gesturesGoTogether() async throws {
        try await withApp("Tests/Apps/Gestures.swift") { page in
            func value(_ label: String) async throws -> String {
                let line = try await page.texts().first { $0.hasPrefix(label + ": ") }
                return String(line?.dropFirst(label.count + 2) ?? "missing")
            }
            /// Taps a text and says what noticed it.
            func tap(_ text: String, times: Int = 1) async throws -> String {
                try await page.tap(label: "Clear")
                try await page.settle()
                for _ in 0..<times { try await page.tap(page.place(of: text)) }
                try await page.advance(milliseconds: 600)
                return try await value("Log")
            }
            try await page.waitFor("Step: idle")

            // Without a gesture, nothing hears the second tap.
            #expect(try await tap("optional", times: 2) == "once")
            try await page.tap(label: "Clear")

            // State of a gesture goes back at once.
            try await page.drag(from: page.place(of: "pull"), by: CGSize(width: 60, height: 0)) {
                try await page.waitFor("Pull: 60")
            }
            try await page.advance(milliseconds: 16)
            #expect(try await value("Pull") == "0")

            // A drag that comes after a press does nothing without it.
            let start = try await page.place(of: "sequence")
            try await page.drag(from: start, by: CGSize(width: 60, height: 0)) {
                let step = try await value("Step")
                #expect(step != "moved 60")
            }
            #expect(try await value("Log") == "")
            try await page.drag(from: start, by: .zero, after: 600) { try await page.waitFor("Step: held") }
            try await page.drag(from: start, by: CGSize(width: 60, height: 0), after: 600) {
                try await page.waitFor("Step: moved 60")
            }
            try await page.settle()
            #expect(try await value("Log") == "dropped:60")
            #expect(try await value("Step") == "idle")

            #expect(try await tap("either") == "single")
            #expect(try await tap("either", times: 2) == "double")
            #expect(try await tap("first") == "parent")
            #expect(try await tap("along") == "parent child")
            #expect(try await tap("usual") == "child")

            let global = try await page.place(of: "global")
            let onScreen = try await page.inApp(global)
            #expect(try await tap("global") == "\(Int(onScreen.x)),\(Int(onScreen.y))")
            // The row begins 45 points left of the middle of its first view.
            let named = try await page.place(of: "named")
            #expect(try await tap("named") == "\(Int(named.x - global.x + 45)),22")
        }
    }

    @Test func twoFingersScaleAndTurn() async throws {
        try await withApp("Tests/Apps/Gestures.swift") { page in
            try await page.waitFor("fingers 1.00 0")
            let middle = try await page.inApp(page.place(of: "fingers 1.00 0"))
            /// Two fingers around the middle.
            func fingers(_ distance: Double, _ degrees: Double) -> (CGPoint, CGPoint) {
                let (x, y) = (cos(degrees * .pi / 180) * distance / 2, sin(degrees * .pi / 180) * distance / 2)
                return (CGPoint(x: middle.x - x, y: middle.y - y), CGPoint(x: middle.x + x, y: middle.y + y))
            }
            try await page.pinch([fingers(40, 0), fingers(60, 15), fingers(80, 30)])
            try await page.waitFor("fingers 2.00 30")
            // Past half a turn it goes on, instead of starting from the other side.
            try await page.pinch((0...5).map { fingers(80 - Double($0) * 8, Double($0) * 40) })
            try await page.waitFor("fingers 0.50 200")
        }
    }

    /// A mouse with Option held, a trackpad and a touch screen all stand for two fingers.
    @Test func thePageKnowsTwoFingers() async throws {
        try await withApp("Tests/Apps/Gestures.swift") { page in
            try await page.waitFor("fingers 1.00 0")
            let middle = try await page.place(of: "fingers 1.00 0")
            func mouse(_ type: String, _ x: Double, _ y: Double, keys: Int, more: [String: Any] = [:]) async throws {
                let event: [String: Any] = ["type": type, "x": x, "y": y, "modifiers": keys]
                try await page.send("Input.dispatchMouseEvent", event.merging(more) { $1 })
                try await page.advance(milliseconds: 20)
            }
            let (option, control, shift) = (1, 2, 8)
            let button: [String: Any] = ["button": "left", "buttons": 1, "clickCount": 1]
            let screen = "document.getElementById('screen').getBoundingClientRect()"
            let center = try await page.evaluate(
                "(({ x, y, width, height }) => [x + width / 2, y + height / 2])(\(screen))")
            let start = try #require(center as? [Double])
            try await mouse("mouseMoved", start[0] + 20, start[1], keys: option)
            // Shift takes both fingers along.
            try await mouse("mouseMoved", middle.x + 20, middle.y, keys: option + shift)
            #expect(try await page.isTrue("!document.getElementById('touch2').hidden"))
            try await mouse("mousePressed", middle.x + 20, middle.y, keys: option, more: button)
            try await mouse("mouseMoved", middle.x + 40, middle.y, keys: option, more: button)
            try await mouse("mouseReleased", middle.x + 40, middle.y, keys: option, more: button)
            try await page.waitFor("fingers 2.00 0")
            #expect(try await page.isTrue("document.getElementById('touch2').hidden"))

            // A trackpad pinch: e to the power of 69.3 / 100 is 2.
            let wheel: [String: Any] = ["deltaX": 0, "deltaY": 69.3]
            try await mouse("mouseWheel", middle.x, middle.y, keys: control, more: wheel)
            try await page.waitFor("fingers 0.50 0")
            try await page.advance(milliseconds: 200)

            for (type, distance) in [("touchStart", 20.0), ("touchMove", 30), ("touchEnd", 0)] {
                let points =
                    type == "touchEnd"
                    ? []
                    : [-1.0, 1].enumerated().map { id, side in
                        ["x": middle.x + side * distance, "y": middle.y, "id": Double(id)]
                    }
                try await page.send("Input.dispatchTouchEvent", ["type": type, "touchPoints": points])
                try await page.advance(milliseconds: 20)
            }
            try await page.waitFor("fingers 1.50 0")
            // One finger works as before after all that.
            try await page.tap("usual")
            try await page.waitFor("Log: child")
        }
    }
}
