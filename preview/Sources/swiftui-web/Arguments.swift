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

    static let usage = """
        Compiles a SwiftUI app to WebAssembly and shows it in the browser.

          swiftui-web serve [project folder, .xcodeproj or .swift file] [--open] [--port NUMBER] [--target NAME]
          swiftui-web stop                    stops the preview of the app in the current folder
          swiftui-web build <project folder, .xcodeproj or .swift file> [-o dist] [--target NAME]

          --open               open the page in the browser
          --stand-ins FOLDER   a Swift package whose targets replace modules that cannot run on the web

        While it serves, these use the app and print what is on the screen. They need no open page:

          swiftui-web describe
          swiftui-web tap "Add" [--hold 1]    a name or #identifier on the screen, or a place such as 200,340
          swiftui-web swipe "Kyoto" left      or right, up, down, or to another name or place
                      [--duration 800]        milliseconds: slow drags, fast flicks
          swiftui-web pinch "Map" 2 [--turn 45]  two fingers: how many times as far apart, and degrees
          swiftui-web type "Oslo" [--into "City"] [--replace] [--enter]
          swiftui-web set "Volume" 0.6        a slider, from 0 to 1
          swiftui-web scroll [down|up|left|right] [--amount 300] [--coordinate 200,600]
          swiftui-web wait-for "Saved" [--gone] [--timeout 10]
          swiftui-web open-url "trips://kyoto"
          swiftui-web show dark               or light, portrait, landscape, a preview, a device or a
                                              text size: xSmall to large to xxxLarge, accessibility1 to 5
          swiftui-web restart

          --json               print the elements as JSON

        And these tell more about it:

          swiftui-web info                    the device, what else can be shown, and what differs from iOS
          swiftui-web inspect ["Oslo"]        which of the app's views draws it, and where that is in the code.
                                              Without a name, what a person clicked with Inspect in the page
          swiftui-web app-log [-n 100] [-f]   what the app printed since it started; -f goes on
          swiftui-web defaults read [KEY]     what it stored in UserDefaults
          swiftui-web defaults write KEY VALUE, defaults delete KEY    seen after a restart
          swiftui-web record start            films the app's screen
          swiftui-web record stop [-o preview.mp4]
          swiftui-web screenshot [preview.png]

        Several previews can run at once, each on a port of its own. Commands use the one of the current folder:
        the app that is there, or that was started from there. Name another with --port.

        After an edit they wait for the new build. They exit with 1 if something went wrong.
        """

    var command: Command
    var words: [String]
    var options: [String: String] = [:]

    init(_ given: [String]) throws {
        guard let name = given.first else { throw Problem(description: "Say what to do.") }
        guard let command = Command(rawValue: name) else {
            let all = Command.allCases.map(\.rawValue).joined(separator: ", ")
            throw Problem(description: "There is no command “\(name)”. There are \(all).")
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
                    ? "“\(name)” needs more: see swiftui-web --help."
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
