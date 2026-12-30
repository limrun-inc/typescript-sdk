import Foundation

/// A picture or film of the app. People save them inside the project, where a new file would otherwise start a build,
/// and the app would lose what it holds.
enum SavedFile {
    private static let mark = "com.limrun.ios-preview.saved"

    static func write(_ data: Data, to file: URL) throws {
        // It carries the mark before it appears in the project. `rename` replaces a file in one step, and never a folder.
        let draft = file.deletingLastPathComponent().appendingPathComponent(".\(UUID().uuidString)")
        try data.write(to: draft)
        setxattr(draft.path, mark, "1", 1, 0, 0)
        guard rename(draft.path, file.path) == 0 else {
            let reason = String(cString: strerror(errno))
            unlink(draft.path)
            throw PageCommand.Failure(description: "Cannot save \(file.path): \(reason)")
        }
    }

    static func isOne(_ file: URL) -> Bool { getxattr(file.path, mark, nil, 0, 0, 0) >= 0 }
}
