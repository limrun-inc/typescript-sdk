import Foundation

/// Uses the app in the page that is open, through the server that shows it.
struct PageCommand {
    let arguments: Arguments
    let servers: RunningServers

    struct Failure: Error, CustomStringConvertible { let description: String }

    /// Prints what is on the screen afterwards, or saves a picture of it.
    func run() async throws {
        let words = [arguments.command.rawValue] + arguments.words
        switch arguments.command {
        case .type:
            try await show(
                ask(
                    words + [
                        arguments.options["--into"] ?? "", arguments.has("--replace") ? "1" : "",
                        arguments.has("--enter") ? "1" : "",
                    ]))
        case .tap:
            // Two numbers are a place, as in `lim ios tap 100 200`.
            let name = arguments.words.joined(separator: ",")
            try await show(ask(["tap", name, arguments.options["--hold"] ?? "0"]))
        case .swipe: try await show(ask(words + [arguments.options["--duration"] ?? ""]))
        case .scroll:
            let direction = arguments.words.first ?? "down"
            try await show(
                ask(["scroll", direction, arguments.options["--amount"] ?? "", arguments.options["--coordinate"] ?? ""])
            )
        case .appLog: try await printLog()
        case .record: try await record()
        case .pinch: try await show(ask(words + [arguments.options["--turn"] ?? "0"]))
        case .waitFor: try await wait()
        case .screenshot:
            let file = arguments.words.first ?? arguments.value("-o", "--output") ?? "preview.png"
            try await save(ask(["screenshot"]), to: file)
        default: try await show(ask(words))
        }
    }

    private func show(_ answer: [String: String]) {
        print((arguments.has("--json") ? answer["json"] : nil) ?? answer["text"] ?? "")
    }

    /// Films go on in the page between two commands.
    private func record() async throws {
        guard arguments.words[0] == "stop" else { return try await show(ask(["record", arguments.words[0]])) }
        let answer = try await ask(["record", "stop"])
        try save(answer, to: arguments.value("-o", "--output") ?? "preview." + (answer["type"] ?? "webm"))
    }

    private func printLog() async throws {
        let count = Int(arguments.value("-n", "--tail") ?? "") ?? 100
        var printed = 0
        var answer = try await ask(["app-log"])
        print((answer["text"] ?? "").split(separator: "\n").suffix(count).joined(separator: "\n"))
        while arguments.has("-f") || arguments.has("--follow") {
            printed = Int(answer["lines"] ?? "") ?? 0
            try await Task.sleep(for: .milliseconds(500))
            answer = try await ask(["app-log"])
            // A restart starts the log again.
            let total = Int(answer["lines"] ?? "") ?? 0
            let new = total < printed ? total : total - printed
            for line in (answer["text"] ?? "").split(separator: "\n").suffix(new) { print(line) }
        }
    }

    private func save(_ answer: [String: String], to path: String) throws {
        guard let picture = answer["picture"], let comma = picture.firstIndex(of: ","),
            let data = Data(base64Encoded: String(picture[comma...].dropFirst()))
        else { throw Failure(description: "The page sent no picture.") }
        let file = URL(fileURLWithPath: path)
        try SavedFile.write(data, to: file)
        print("Saved \(file.path)")
    }

    /// Looks again and again, so that it also outlasts a new build of the app.
    private func wait() async throws {
        let (name, isGone) = (arguments.words[0], arguments.has("--gone"))
        let seconds = Double(arguments.options["--timeout"] ?? "") ?? 10
        let end = Date(timeIntervalSinceNow: seconds)
        while true {
            let answer = try await ask(["sees", name])
            if (answer["sees"] == "1") != isGone { return show(answer) }
            if Date() > end {
                let problem = isGone ? "“\(name)” is still on the screen" : "“\(name)” did not appear"
                throw Failure(
                    description: "\(problem) after \(seconds.formatted()) s. This is what there is:\n\n"
                        + (answer["text"] ?? ""))
            }
            try await Task.sleep(for: .milliseconds(200))
        }
    }

    /// Looks for a moment, because `serve` may have been started just before.
    private func port() async throws -> UInt16 {
        if let port = arguments.port { return port }
        for _ in 0..<30 {
            if let server = try? servers.find() { return server.port }
            try await Task.sleep(for: .milliseconds(100))
        }
        return try servers.find().port
    }

    private func ask(_ words: [String]) async throws -> [String: String] {
        let address = try await "http://localhost:\(port())/"
        var request = URLRequest(url: URL(string: address + "__ask")!)
        request.httpMethod = "POST"
        // A build may come first.
        request.timeoutInterval = 600
        request.httpBody = try JSONEncoder().encode(words)
        guard let (data, response) = try? await URLSession.shared.data(for: request) else {
            throw Failure(
                description: "Nothing is served at \(address). Start it with: lim preview serve <project>")
        }
        guard (response as? HTTPURLResponse)?.statusCode == 200 else {
            throw Failure(description: String(decoding: data, as: UTF8.self) + " " + address)
        }
        let answer = try JSONDecoder().decode([String: String].self, from: data)
        if let problem = answer["error"] { throw Failure(description: problem) }
        return answer
    }
}
