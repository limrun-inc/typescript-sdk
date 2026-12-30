import Foundation

/// The parsed command line.
struct Arguments {
    enum Command: String, CaseIterable {
        case build, serve, stop
        case describe, tap, swipe, pinch, type, set, scroll, show, restart, info, inspect, defaults, record, screenshot
        case waitFor = "wait-for"
        case openURL = "open-url"
        case appLog = "app-log"

        /// How many words may follow it.
        var words: ClosedRange<Int> {
            switch self {
            case .build, .type, .show, .waitFor, .openURL, .record: 1...1
            case .tap: 1...2
            case .defaults: 1...3
            case .swipe, .pinch, .set: 2...2
            case .describe, .restart, .info, .appLog, .stop: 0...0
            case .serve, .scroll, .screenshot, .inspect: 0...1
            }
        }

        /// The options it knows, and whether a value follows.
        var options: [String: Bool] {
            switch self {
            case .build: ["-o": true, "--target": true, "--stand-ins": true]
            case .serve: ["--port": true, "--target": true, "--stand-ins": true, "--open": false]
            case .tap: ["--port": true, "--json": false, "--hold": true]
            case .pinch: ["--port": true, "--json": false, "--turn": true]
            case .type: ["--port": true, "--json": false, "--into": true, "--replace": false, "--enter": false]
            case .swipe: ["--port": true, "--json": false, "--duration": true]
            case .scroll: ["--port": true, "--json": false, "--amount": true, "--coordinate": true]
            case .waitFor: ["--port": true, "--json": false, "--gone": false, "--timeout": true]
            case .appLog: ["--port": true, "--tail": true, "-n": true, "--follow": false, "-f": false]
            case .record: ["--port": true, "--output": true, "-o": true]
            case .screenshot: ["--port": true, "--output": true, "-o": true]
            case .info, .inspect, .defaults, .stop: ["--port": true]
            default: ["--port": true, "--json": false]
            }
        }
    }

    struct Problem: Error, CustomStringConvertible { let description: String }

    var command: Command
    var words: [String]
    var options: [String: String] = [:]

    init(_ given: [String]) throws {
        let given = Self.isApp(given.first) ? ["serve", "--open"] + given : given
        let name = given[0]
        guard let command = Command(rawValue: name) else {
            let all = Command.allCases.map(\.rawValue).joined(separator: ", ")
            throw Problem(description: "There is no app or command “\(name)”. The commands are \(all).")
        }
        self.command = command
        words = []
        var rest = given.dropFirst()
        while let word = rest.popFirst() {
            guard word.hasPrefix("-"), word.count > 1 else {
                words.append(word)
                continue
            }
            guard let hasValue = command.options[word] else {
                if let space = word.firstIndex(of: " "), command.options[String(word[..<space])] != nil {
                    // zsh hands over $PORT with "--port 5181" in it as one word.
                    throw Problem(description: "“\(word)” came as one word. Pass the option and its value apart.")
                }
                let all = command.options.keys.sorted().joined(separator: ", ")
                throw Problem(description: "“\(name)” has no option \(word). It has \(all).")
            }
            guard let value = hasValue ? rest.popFirst() : "" else {
                throw Problem(description: "A value is missing after \(word).")
            }
            options[word] = value
        }
        guard command.words.contains(words.count) else {
            throw Problem(
                description: words.count < command.words.lowerBound
                    ? "“\(name)” needs more: see lim preview help."
                    : "“\(name)” does not take “\(words.last!)”. Put quotes around names with spaces.")
        }
        if let port = options["--port"], UInt16(port) == nil {
            throw Problem(description: "--port needs a number up to 65535, not “\(port)”.")
        }
        for option in ["--hold", "--timeout", "--turn", "--duration", "--amount", "--tail", "-n"] {
            if let value = options[option], Double(value) == nil {
                throw Problem(description: "\(option) needs a number, not “\(value)”.")
            }
        }
    }

    /// Whether the command line starts with an app to show, or its options, instead of a command.
    private static func isApp(_ word: String?) -> Bool {
        guard let word else { return true }
        return Command(rawValue: word) == nil && (word.hasPrefix("-") || FileManager.default.fileExists(atPath: word))
    }

    var project: String { words.first ?? "." }
    var target: String? { options["--target"] }
    var standIns: String? { options["--stand-ins"] }
    var output: String { options["-o"] ?? "dist" }
    /// The first of several spellings of an option that was given.
    func value(_ names: String...) -> String? { names.lazy.compactMap { options[$0] }.first }
    /// The port somebody chose. Otherwise `serve` takes a free one and the other commands look for it.
    var port: UInt16? {
        UInt16(options["--port"] ?? "") ?? UInt16(ProcessInfo.processInfo.environment["PORT"] ?? "")
    }
    func has(_ option: String) -> Bool { options[option] != nil }
}
