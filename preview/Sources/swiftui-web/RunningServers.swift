import Foundation
import PreviewCompiler

/// The servers that run on this machine, so that nobody has to remember ports. Each keeps a file here, and holds a lock
/// on it for as long as it runs, however it ends.
struct RunningServers {
    struct Entry: Codable {
        var port: UInt16
        var process: Int32
        var project: String
        /// The folder it was started from.
        var origin: String

        var address: String { "http://localhost:\(port)" }
    }

    private let folder: URL

    init(_ toolchain: Toolchain) { folder = toolchain.home.appendingPathComponent(".build/servers") }

    /// Tells the commands about the server in this process.
    func add(port: UInt16, project: String) throws {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let entry = Entry(port: port, process: getpid(), project: Self.whole(project), origin: Self.whole("."))
        let file = Darwin.open(
            folder.appendingPathComponent("\(port).json").path, O_RDWR | O_CREAT | O_EXLOCK | O_CLOEXEC, 0o644)
        guard file >= 0 else { throw POSIXError(.init(rawValue: errno) ?? .EIO) }
        ftruncate(file, 0)
        // It stays open, and with it the lock.
        try FileHandle(fileDescriptor: file, closeOnDealloc: false).write(contentsOf: JSONEncoder().encode(entry))
    }

    /// The server that already shows a project.
    func show(_ project: String) -> Entry? { entries().first { $0.project == Self.whole(project) } }

    /// The server of the app in this folder or around it, or the one started from here.
    func find() throws -> Entry {
        let here = Self.whole(".")
        let all = entries()
        let mine = all.filter { $0.origin == here || (here + "/").hasPrefix($0.project + "/") }
        if mine.count == 1 { return mine[0] }
        let start = "Start one with: lim preview serve <project>"
        if all.isEmpty { throw PageCommand.Failure(description: "No preview is running. " + start) }
        let list = (mine.isEmpty ? all : mine).map { "  --port \($0.port)   \($0.project)" }
        throw PageCommand.Failure(
            description: (mine.isEmpty
                ? "No preview belongs to this folder. \(start)\nThese are running:"
                : "Several previews belong to this folder. Choose one:") + "\n" + list.joined(separator: "\n"))
    }

    /// Stops the server of this folder, or the one with a port.
    func stop(port: UInt16?) throws {
        let entry = try port.map(find(port:)) ?? find()
        guard kill(entry.process, SIGTERM) == 0 else {
            throw PageCommand.Failure(
                description: "Cannot stop process \(entry.process): \(String(cString: strerror(errno)))")
        }
        print("Stopped the preview of \(entry.project) at port \(entry.port)")
    }

    private func find(port: UInt16) throws -> Entry {
        guard let entry = entries().first(where: { $0.port == port }) else {
            throw PageCommand.Failure(description: "No preview runs at port \(port).")
        }
        return entry
    }

    private func entries() -> [Entry] {
        let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
        return files.filter(Self.isLocked).compactMap {
            try? JSONDecoder().decode(Entry.self, from: Data(contentsOf: $0))
        }.sorted { $0.port < $1.port }
    }

    private static func isLocked(_ file: URL) -> Bool {
        let opened = Darwin.open(file.path, O_RDONLY | O_SHLOCK | O_NONBLOCK | O_CLOEXEC)
        guard opened < 0 else {
            close(opened)
            return false
        }
        return errno == EWOULDBLOCK
    }

    private static func whole(_ path: String) -> String {
        URL(fileURLWithPath: path).resolvingSymlinksInPath().standardizedFileURL.path
    }
}
