import Foundation

/// Compiles one Swift module, leaving out the modifiers that the runtime lacks.
struct SwiftCompile {
    let toolchain: Toolchain
    /// Where the prepared sources go.
    let folder: URL

    struct Outcome {
        /// Nil when it worked, otherwise what the compiler printed.
        var log: String?
        /// Modifiers that have no effect, by where they are used.
        var ignored: [Findings.ModifierUse]
    }

    func run(_ sources: inout PreparedSources, _ arguments: [String]) throws -> Outcome {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        // The runtime accepts some modifiers and does not carry them out.
        let known = toolchain.names("ignored-modifiers.txt").subtracting(sources.found.functions)
        var outcome = Outcome(ignored: sources.found.modifierUses.filter { known.contains($0.name) })
        // Leaving out one modifier can uncover the next, since the compiler gives up on a chain at the first error.
        for _ in 0..<12 {
            try sources.write(to: folder)
            let result = try toolchain.run(arguments)
            if result.status == 0 {
                outcome.log = nil
                return outcome
            }
            outcome.log = result.output
            let dropped = dropMissingModifiers(result.output, from: &sources)
            if dropped.isEmpty { break }
            outcome.ignored += dropped
        }
        return outcome
    }

    /// Removes modifiers that Apple has and the runtime does not.
    private func dropMissingModifiers(_ log: String, from sources: inout PreparedSources) -> [Findings.ModifierUse] {
        let known = toolchain.appleNames
        var dropped: [Findings.ModifierUse] = []
        for missing in MissingMember.all(in: log) {
            let type = String(missing.type.prefix { $0.isLetter || $0.isNumber || $0 == "_" })
            guard known.contains(missing.name), !sources.found.functions.contains(missing.name),
                !sources.found.types.contains(type), let path = sources.prepared[missing.path],
                let text = sources.text[path],
                let shorter = dropModifier(missing.name, line: missing.line, column: missing.column, in: text)
            else { continue }
            sources.text[path] = shorter
            dropped.append(.init(name: missing.name, line: missing.line, file: missing.path))
        }
        return dropped
    }
}
