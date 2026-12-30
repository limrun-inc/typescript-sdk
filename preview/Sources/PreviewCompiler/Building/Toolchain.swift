import Foundation

/// Where the Swift compiler, the WebAssembly SDK and the built runtime live.
public struct Toolchain {
    public let home: URL

    public init(home: URL) { self.home = home }

    /// Finds the repository by looking for the runtime sources in the folders above the executable.
    public static func locate(executable: URL) throws -> Toolchain {
        if let path = ProcessInfo.processInfo.environment["SWIFTUI_WEB_HOME"] {
            return Toolchain(home: URL(fileURLWithPath: path))
        }
        var folder = executable.resolvingSymlinksInPath().deletingLastPathComponent()
        while folder.path != "/" {
            if FileManager.default.fileExists(atPath: folder.path + "/Runtime/SwiftUI") {
                return Toolchain(home: folder)
            }
            folder.deleteLastPathComponent()
        }
        throw Failure("Cannot find the swiftui-web folder. Set SWIFTUI_WEB_HOME to its path.")
    }

    var swiftc: URL { home.appendingPathComponent(".toolchain/usr/bin/swiftc") }
    var clang: URL { home.appendingPathComponent(".toolchain/usr/bin/clang") }
    var web: URL { home.appendingPathComponent("Web") }
    var moduleMaps: URL { home.appendingPathComponent("Runtime/CHost") }
    var moduleCache: URL { home.appendingPathComponent(".build/mc") }
    public var runtime: URL { home.appendingPathComponent(".build/runtime") }

    func wasmSDK() throws -> URL {
        let folder = home.appendingPathComponent(".toolchain/sdk")
        let bundle = try? FileManager.default.contentsOfDirectory(atPath: folder.path).first {
            $0.hasSuffix(".artifactbundle")
        }
        guard let bundle else { throw Failure("The WebAssembly SDK is missing. Run Scripts/setup.sh.") }
        let name = bundle.replacingOccurrences(of: ".artifactbundle", with: "")
        return folder.appendingPathComponent("\(bundle)/\(name)/wasm32-unknown-wasip1")
    }

    /// Names listed one per line in a file of the built runtime. A missing file is an empty list.
    func names(_ file: String) -> Set<String> {
        let text = (try? String(contentsOf: runtime.appendingPathComponent(file), encoding: .utf8)) ?? ""
        return Set(text.split(separator: "\n").map(String.init))
    }

    /// Names in Apple's SwiftUI, listed on this Mac by Scripts/list-apple-names.sh. See Docs/CleanRoom.md.
    var appleNames: Set<String> { names("apple-names.txt") }

    /// Runs the Swift compiler, or another program of the toolchain.
    func run(_ arguments: [String], with program: URL? = nil) throws -> (status: Int32, output: String) {
        let process = Process()
        let pipe = Pipe()
        process.executableURL = program ?? swiftc
        process.arguments = arguments
        process.standardOutput = pipe
        process.standardError = pipe
        try process.run()
        let data = pipe.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        return (process.terminationStatus, String(decoding: data, as: UTF8.self))
    }

    /// Runs `swift package`, which answers on one output and tells what it does on the other.
    func runPackage(_ arguments: [String]) throws -> (status: Int32, output: Data, errors: Data) {
        let process = Process()
        let pipe = Pipe()
        let errors = FileManager.default.temporaryDirectory.appendingPathComponent("swiftui-web-\(UUID().uuidString)")
        FileManager.default.createFile(atPath: errors.path, contents: nil)
        defer { try? FileManager.default.removeItem(at: errors) }
        process.executableURL = home.appendingPathComponent(".toolchain/usr/bin/swift")
        // Looking for passwords in the keychain opens a dialog, and the build would wait for its answer.
        process.arguments = ["package", "--disable-keychain"] + arguments
        process.standardOutput = pipe
        process.standardError = try FileHandle(forWritingTo: errors)
        try process.run()
        let output = pipe.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        return (process.terminationStatus, output, (try? Data(contentsOf: errors)) ?? Data())
    }
}
