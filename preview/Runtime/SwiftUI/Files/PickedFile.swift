/// A file or photo that was picked. Its data stays in the page until the app asks for it.
struct PickedFile {
    let number: Int, type: UTType, name: String

    /// Browsers open the picker only just after a click or a key.
    /// - Parameters:
    ///   - types: What can be picked, as the `accept` of an input in HTML. Nothing is anything.
    ///   - limit: How many can be picked. 0 is any number.
    static func pick(_ types: String, limit: Int) async -> [PickedFile] {
        let answer = try? await BrowserFetch.fetch("PHOTOS", "\(types)\n\(limit)")
        return (answer?.1 ?? "").split(separator: "\n").compactMap { line in
            let parts = line.split(separator: "\t", omittingEmptySubsequences: false).map(String.init)
            guard parts.count == 3, let number = Int(parts[0]) else { return nil }
            let ending = (parts[2] as NSString).pathExtension
            let kinds = [UTType(mimeType: parts[1]), UTType(filenameExtension: ending)].compactMap { $0 }
            let type = kinds.first(where: \.isDeclared) ?? .data
            return PickedFile(number: number, type: type, name: parts[2])
        }
    }
    func data() async throws -> Data { try await BrowserFetch.fetch("PHOTO", String(number)).2 }

    /// Lets someone pick, and copies what they picked to where the app can read it.
    static func copies(of types: [UTType], limit: Int) async throws -> [URL] {
        var copies: [URL] = []
        for file in await pick(UTType.accepted(types), limit: limit) {
            copies.append(try newFile(file.name, try await file.data()))
        }
        return copies
    }
    /// Files of the same name each get a folder.
    static func newFile(_ name: String, _ data: Data) throws -> URL {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appendingPathComponent(name)
        try data.write(to: file)
        return file
    }
    /// The browser saves it with its other downloads.
    static func save(_ file: URL) async throws {
        let type = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        _ = try await BrowserFetch.fetch(
            "SAVE", "\(file.lastPathComponent)\n\(type)", [:], try Data(contentsOf: file))
    }
}
