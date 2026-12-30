import Foundation
import PreviewCompiler
import PreviewServer

/// Builds an app of this repository once and serves it on a port of its own, so tests do not share saved settings.
struct ServedApp {
    static let home = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    private static let builds = Builds()
    private static let ports = Ports()

    let server: Server
    let url: URL

    init(_ path: String) async throws {
        let output = try await Self.builds.output(for: path)
        let port = await Self.ports.next()
        let places = CrashPlaces(output.appendingPathComponent("app.wasm"), toolchain: Toolchain(home: Self.home))
        server = try Server(output, port: port, lines: { (try? places.lines(at: $0)) ?? [] }) {}
        url = URL(string: "http://localhost:\(port)/")!
    }

    private actor Builds {
        private var running: [String: Task<URL, any Error>] = [:]

        func output(for path: String) async throws -> URL {
            if let build = running[path] { return try await build.value }
            let build = Task {
                try await Turns.forBuilds.run { try Self.build(path) }
            }
            running[path] = build
            return try await build.value
        }

        private static func build(_ path: String) throws -> URL {
            let project = try Project(ServedApp.home.appendingPathComponent(path).path, target: nil)
            let output = ServedApp.home.appendingPathComponent(".build/browser-tests/\(project.name)")
            let toolchain = Toolchain(home: ServedApp.home)
            let result = try PreviewBuild(project, toolchain: toolchain, output: output, optimize: false).run()
            if let error = result.error { throw Browser.Problem(description: error) }
            return output
        }
    }

    private actor Ports {
        private var last = UInt16.random(in: 20000..<40000)
        func next() -> UInt16 {
            last += 1
            return last
        }
    }
}

/// Serves an app, opens it, runs the test and checks that the app did not crash.
func withApp(_ path: String, _ test: (Browser) async throws -> Void) async throws {
    let app = try await ServedApp(path)
    try await Turns.forBrowsers.run { try await use(app, test) }
}

private func use(_ app: ServedApp, _ test: (Browser) async throws -> Void) async throws {
    let browser = try await Browser(url: app.url)
    do {
        try await test(browser)
        let error = try await browser.error()
        if !error.isEmpty { throw Browser.Problem(description: error) }
    } catch {
        await browser.close()
        throw error
    }
    await browser.close()
}
