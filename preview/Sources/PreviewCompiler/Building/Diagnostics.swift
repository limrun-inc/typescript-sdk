import Foundation

/// A member the compiler could not find, from its "has no member" error.
struct MissingMember: Equatable {
    var path: String
    var line: Int
    var column: Int
    var type: String
    var name: String

    static func all(in log: String) -> [MissingMember] {
        let pattern =
            /(?m)^(.+?):(\d+):(\d+): error: (?:value of type '(.+?)'|.*?type '(.+?)') has no member '(\w+)'/
        return log.matches(of: pattern).map {
            MissingMember(
                path: String($0.1), line: Int($0.2)!, column: Int($0.3)!, type: String($0.4 ?? $0.5 ?? ""),
                name: String($0.6))
        }
    }
}

enum Diagnostics {
    /// Keeps the errors of a compiler log, explaining what the preview lacks.
    static func readable(_ log: String, appleNames: Set<String>) -> String {
        var lines: [String] = []
        var insideError = false
        for line in log.components(separatedBy: "\n") {
            guard let match = line.firstMatch(of: /^(.+?):(\d+):(\d+): (\w+): (.*)/) else {
                if insideError || line.hasPrefix("wasm-ld: error") || line.hasPrefix("error:") { lines.append(line) }
                continue
            }
            insideError = match.4 == "error"
            guard insideError else { continue }
            lines.append("\(shortPath(String(match.1))):\(match.2):\(match.3): \(match.5)")
            if let hint = hint(String(match.5), appleNames) { lines.append("  " + hint) }
        }
        return lines.isEmpty ? log : lines.joined(separator: "\n")
    }

    private static func hint(_ message: String, _ appleNames: Set<String>) -> String? {
        if let module = message.firstMatch(of: /no such module '(\w+)'/)?.1 {
            return "\(module) is not available in the web preview. "
                + "README.md lists the frameworks that are, and Swift packages work too."
        }
        if message.contains("external macro implementation type") {
            return "The web preview cannot run macros that come from packages yet."
        }
        let name =
            message.firstMatch(of: /cannot find (?:type )?'(\w+)' in scope/)?.1
            ?? message.firstMatch(of: /has no member '(\w+)'/)?.1
        guard let name, appleNames.contains(String(name)) else { return nil }
        return "Apple's SwiftUI has \(name), but the web preview does not support it yet."
    }

    /// Says why a package's module is missing.
    static func explain(_ error: String, unavailable: [String: String]) -> String {
        error.components(separatedBy: "\n").map { line in
            guard let module = line.firstMatch(of: /^  (\w+) is not available in the web preview\./)?.1,
                let reason = unavailable[String(module)]
            else { return line }
            return "  The package's module \(module) is not available in the web preview: \(reason)."
        }.joined(separator: "\n")
    }

    /// The path as the user would type it from the current folder.
    static func shortPath(_ path: String) -> String {
        let here = FileManager.default.currentDirectoryPath + "/"
        return path.hasPrefix(here) ? String(path.dropFirst(here.count)) : path
    }
}
