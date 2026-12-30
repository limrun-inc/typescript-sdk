import Foundation
import SwiftParser

/// The sources of one module after rewriting, plus the files we add.
struct PreparedSources {
    /// Contents by path in the work folder.
    var text: [String: String] = [:]
    /// The path in the work folder for each of the user's files, by which the compiler calls them.
    private(set) var prepared: [String: String] = [:]
    var found = Findings()
    private var previews: [String] = []

    /// - Parameter clashes: Public types of packages, by module, that share their name with one of Apple's.
    /// - Parameter models: Their classes have what extensions in the files override.
    init(
        _ files: [URL], in folder: URL, isIOS: Bool = true, clashes: [String: [String: String]] = [:],
        models: [DataModel] = []
    ) throws {
        let generated = Set(models.flatMap(\.classNames))
        var rewriters: [SourceRewriter] = []
        for (index, file) in files.enumerated() {
            if file.lastPathComponent == "main.swift" {
                throw Failure("main.swift is not supported. Use a SwiftUI `@main` app or a `#Preview`.")
            }
            let source = try String(contentsOf: file, encoding: .utf8)
            let rewriter = SourceRewriter(
                file: index, source: source, isIOS: isIOS, clashes: clashes, generated: generated)
            rewriters.append(rewriter)
            found.messages.formUnion(rewriter.found.messages)
        }
        let overrides = found.messages.needed
        // An app may have a type `Speech`, and means that one with `Speech.start`.
        let ownTypes = rewriters.reduce(into: Set()) { $0.formUnion($1.found.outermostTypes) }.intersection(
            SourceRewriter.ours)
        for (index, file) in files.enumerated() {
            var rewriter = rewriters[index]
            if !overrides.isDisjoint(with: rewriter.found.messages.all)
                || ownTypes.contains(where: { rewriter.source.contains($0 + ".") })
            {
                rewriter = SourceRewriter(
                    file: index, source: rewriter.source, isIOS: isIOS, overrides: overrides, clashes: clashes,
                    generated: generated, ownTypes: ownTypes)
            }
            // Two files may share a name in different folders, so the index keeps paths apart.
            let path = folder.appendingPathComponent("\(index)_\(file.lastPathComponent)").path
            text[path] = rewriter.rewritten()
            prepared[file.path] = path
            if let app = rewriter.found.app {
                if let other = found.app {
                    throw Failure(
                        "Two @main apps were found (\(other) and \(app)). Choose one with --target or pass its folder.")
                }
                found.app = app
                found.startsWithDelegate = rewriter.found.startsWithDelegate
            }
            found.sceneDelegates += rewriter.found.sceneDelegates
            found.imports.formUnion(rewriter.found.imports)
            found.types.formUnion(rewriter.found.types)
            found.colors.formUnion(rewriter.found.colors)
            found.publicTypes.merge(rewriter.found.publicTypes) { a, _ in a }
            found.symbols.formUnion(rewriter.found.symbols)
            found.extensionOverrides.merge(rewriter.found.extensionOverrides, uniquingKeysWith: +)
            found.encrypts = found.encrypts || rewriter.found.encrypts
            found.functions.formUnion(rewriter.found.functions)
            found.modifierUses += rewriter.found.modifierUses.map { use in
                Findings.ModifierUse(name: use.name, line: use.line, file: file.path)
            }
            let name = file.deletingPathExtension().lastPathComponent
            previews += rewriter.found.previews.map { $0.registration(defaultName: name) }
        }
    }

    /// Adds the code that starts the app or shows its previews.
    mutating func addStart(shaders: String, models: [DataModel], in folder: URL) throws {
        if found.app == nil, previews.isEmpty {
            throw Failure("Nothing to show: no SwiftUI `@main` app, `#Preview` or PreviewProvider was found.")
        }
        let scenes = found.sceneDelegates.map { "(\($0).self, { \($0)() })" }.joined(separator: ", ")
        let start =
            switch found.app {
            case nil: "_runPreviews()"
            case let app? where found.startsWithDelegate: "_runDelegate(\(app)())"
            case let app?: app + ".main()"
            }
        text[folder.appendingPathComponent("__main.swift").path] = """
            import SwiftUI
            @main struct __Main { @MainActor static func main() {
            \(shaders)
            \(models.map { $0.registration(types: found.types) }.joined(separator: "\n"))
            \(previews.joined(separator: "\n"))
            \(scenes.isEmpty ? "" : "_sceneDelegates = [\(scenes)]")
            \(start)
            } }

            """
    }

    /// Adds the classes that Xcode generates for Core Data models.
    mutating func addClasses(of models: [DataModel], in folder: URL) {
        let classes = models.map { $0.classes(overriding: found.extensionOverrides) }.joined()
        if classes.isEmpty { return }
        text[folder.appendingPathComponent("__models.swift").path] = "import SwiftUI\n" + classes
    }

    /// Adds what Xcode generates for a module with resources.
    mutating func addResources(symbols: String, bundle: String?, in folder: URL) {
        text[folder.appendingPathComponent("__assets.swift").path] = symbols
        guard let bundle else { return }
        text[folder.appendingPathComponent("__bundle.swift").path] = """
            import SwiftUI
            extension Bundle { static let module = Bundle(_package: "\(bundle)") }

            """
    }

    /// Writes files that changed and removes files that are gone, so an unchanged app keeps its timestamps.
    func write(to folder: URL) throws {
        let origins = Dictionary(uniqueKeysWithValues: prepared.map { ($1, $0) })
        for (path, text) in text {
            // Errors, crashes and `#file` then name the user's file and its lines.
            let origin = origins[path].map { "#sourceLocation(file: \($0.debugDescription), line: 1)\n" }
            let contents = (origin ?? "") + text
            guard (try? String(contentsOfFile: path, encoding: .utf8)) != contents else { continue }
            try contents.write(toFile: path, atomically: true, encoding: .utf8)
        }
        for file in try FileManager.default.contentsOfDirectory(atPath: folder.path) {
            let path = folder.path + "/" + file
            if text[path] == nil { try FileManager.default.removeItem(atPath: path) }
        }
    }
}
