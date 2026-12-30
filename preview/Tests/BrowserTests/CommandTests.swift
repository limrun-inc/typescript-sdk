import Testing

/// What the command line can do with the app in the page.
@Suite struct CommandTests {
    /// Carries out the words that the server passes on, while time goes by.
    private func run(_ words: [String], _ page: Browser) async throws -> [String: String] {
        let list = words.map { "'\($0)'" }.joined(separator: ",")
        _ = try await page.evaluate(
            """
            window.reply = null
            import('/loader/agent.js').then((agent) => agent.carryOut([\(list)]))
              .catch((error) => ({ error: error.message })).then((reply) => (window.reply = reply))
            0
            """)
        for _ in 0..<400 {
            if let reply = try await page.evaluate("window.reply") as? [String: String] { return reply }
            try await page.advance(milliseconds: 25)
        }
        throw Browser.Problem(description: "\(words) did not end")
    }

    @Test func commandsUseTheApp() async throws {
        try await withApp("Tests/Apps/Commands.swift") { page in
            func text(_ words: String...) async throws -> String {
                let reply = try await run(words, page)
                return reply["text"] ?? "error: " + (reply["error"] ?? "")
            }
            #expect(try await text("describe").contains("button \"Add a city\" #add at "))
            #expect(try await text("tap", "Add", "0").contains("could be “Add a city”, “Add a country”"))
            #expect(try await text("tap", "Paris", "0").contains("There is no “Paris” on the screen"))
            _ = try await text("tap", "#add", "0")
            #expect(try await text("app-log") == "adding")
            #expect(try await text("tap", "hold me", "1").contains("button \"Copy\""))
            _ = try await text("tap", "Copy", "0")
            #expect(try await text("set", "Volume", "0.8").contains("Volume is 8"))
            #expect(try await text("type", "Bergen", "City", "1", "1").contains("text \"Bergen\""))
            #expect(try await text("open-url", "trips://kyoto/1").contains("Link: kyoto"))
            #expect(try await text("swipe", "Oslo", "left").contains("button \"Delete\""))
            #expect(!(try await text("tap", "Delete", "0")).contains("Oslo"))
            #expect(
                try await text("inspect", "Kyoto").contains(
                    "drawn by CityRow (Commands.swift:40)\n  in Commands (Commands.swift:8)"))
            // A person points at the row, and an agent asks for it later.
            _ = try await page.evaluate("document.getElementById('inspect').click()")
            try await page.waitUntil("Inspect is on") {
                try await page.isTrue("document.getElementById('inspect').ariaPressed === 'true'")
            }
            try await page.tap("Kyoto")
            #expect(try await text("inspect").contains("text \"Kyoto\""))
            _ = try await page.evaluate("document.getElementById('inspect').click()")
            #expect(try await text("defaults", "write", "visits", "3") == "visits = 3")
            #expect(try await text("defaults", "read", "visits") == "visits = 3")
            #expect(try await text("defaults", "delete", "visits") == "The app has stored nothing.")
            #expect(try await run(["sees", "Kyoto"], page)["sees"] == "1")
            #expect(try await run(["sees", "Oslo"], page)["sees"] == "")
        }
    }

    @Test func commandsSayWhatStopsATap() async throws {
        try await withApp("Tests/Apps/Mishaps.swift") { page in
            func text(_ words: String...) async throws -> String {
                let reply = try await run(words, page)
                return reply["text"] ?? "error: " + (reply["error"] ?? "")
            }
            #expect(try await text("describe").contains("switch \"Reminders\" off at "))
            #expect(try await text("tap", "Reminders", "0").contains("switch \"Reminders\" on at "))
            #expect(try await text("tap", "Save", "0") == "error: “Save” is disabled.")
            #expect(try await text("tap", "Open", "0").contains("button \"Pick\" covered at "))
            #expect(!(try await text("tap", "Close", "0")).contains("covered"))
            let crash = try await text("tap", "Pick", "0")
            #expect(crash.contains("Index out of range\n  at Mishaps.swift:12\n  at Mishaps.swift:20\n"), "\(crash)")
            #expect(try await text("inspect", "Pick") == crash)
            // The test ends without an error.
            _ = try await page.evaluate("document.getElementById('error').textContent = ''")
        }
    }

    @Test func aCommandUsesTwoFingers() async throws {
        try await withApp("Tests/Apps/Gestures.swift") { page in
            try await page.waitFor("fingers 1.00 0")
            _ = try await run(["pinch", "fingers", "2.5", "-30"], page)
            try await page.waitFor("fingers 2.50 -30")
        }
    }
}
