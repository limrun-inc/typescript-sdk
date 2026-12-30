import Foundation

/// Where the app's own types are declared, so that the page can say which file draws what one points at.
struct SourcePlaces {
    /// Names of types, and `Folder/File.swift:12` for each declaration.
    private(set) var places: [String: [String]] = [:]
    private let root: String

    /// - Parameter root: The folder that paths start from. The page may be published, so it must not have full paths.
    init(from root: URL) { self.root = root.path + "/" }

    mutating func add(_ files: [URL]) {
        let declaration =
            /^\s*(?:@\w+\s+|public\s+|private\s+|fileprivate\s+|internal\s+|package\s+|final\s+)*struct\s+(\w+)/
        for file in files {
            guard let text = try? String(contentsOf: file, encoding: .utf8) else { continue }
            let path = file.path.hasPrefix(root) ? String(file.path.dropFirst(root.count)) : file.lastPathComponent
            for (index, line) in text.split(separator: "\n", omittingEmptySubsequences: false).enumerated() {
                guard line.contains("struct"), let found = line.prefixMatch(of: declaration) else { continue }
                places[String(found.1), default: []].append("\(path):\(index + 1)")
            }
        }
    }

    func write(to file: URL) throws {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        try encoder.encode(places).write(to: file)
    }
}
