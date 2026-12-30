import Foundation

/// A headless Chrome. Starting one takes longer than most tests, so the next test uses it again, with a tab of its own.
///
/// Tests share nothing in it: each app has a port of its own, and browsers keep what pages store apart by port.
final class Chrome: Sendable {
    struct Tab { let id: String, socket: URL }

    private static let idle = Idle(), idleForFilms = Idle()

    /// Runs Chrome until `lifeline` closes. The system closes it too when the tests end or are stopped halfway, so that no
    /// Chrome stays behind.
    private let process = Process(), lifeline = Pipe()
    private static let runner = """
        "$0" "$@" < /dev/null & chrome=$!
        read -r _
        kill $chrome; (sleep 5; kill -9 $chrome) 2> /dev/null & wait $chrome
        rm -rf "$PROFILE"
        """
    private let profile: URL
    private let isForFilms: Bool

    /// Opens an empty tab in a Chrome that no other test uses now.
    /// - Parameter isForFilms: Whether to draw frames as fast as possible and not at the pace of a screen. Such a Chrome
    ///   takes no more screenshots once it lost the graphics device, so its test has to start again then.
    static func openTab(isForFilms: Bool) async throws -> (Chrome, Tab) {
        let chrome = try await (isForFilms ? idleForFilms : idle).take() ?? Chrome(isForFilms: isForFilms)
        do { return (chrome, try await chrome.openTab()) } catch {
            await chrome.quit()
            throw error
        }
    }

    private init(isForFilms: Bool) throws {
        self.isForFilms = isForFilms
        profile = FileManager.default.temporaryDirectory.appendingPathComponent("swiftui-web-\(UUID().uuidString)")
        let program =
            ProcessInfo.processInfo.environment["CHROME"]
            ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
        process.executableURL = URL(fileURLWithPath: "/bin/sh")
        process.standardInput = lifeline
        process.environment = ProcessInfo.processInfo.environment.merging(["PROFILE": profile.path]) { $1 }
        process.arguments = [
            "-c", Self.runner, program, "--headless=new", "--remote-debugging-port=0",
            "--user-data-dir=" + profile.path, "--no-first-run",
            "--no-default-browser-check", "--disable-smooth-scrolling", "--window-size=900,1000",
            // Chrome would otherwise wait for someone to let it into the keychain.
            "--use-mock-keychain",
            // Chrome gives a page no other graphics device once its drawing process has stopped, until a person reloads
            // it, and after a few stops no page gets one.
            "--disable-domain-blocking-for-3d-apis", "--disable-gpu-process-crash-limit",
            "--force-device-scale-factor=\(Int(Browser.scale))",
            "--force-color-profile=srgb", "--hide-scrollbars", "about:blank",
        ]
        if isForFilms { process.arguments!.append("--disable-frame-rate-limit") }
        process.standardOutput = FileHandle.nullDevice
        process.standardError = FileHandle.nullDevice
        try process.run()
    }

    private func openTab() async throws -> Tab {
        let portFile = profile.appendingPathComponent("DevToolsActivePort")
        for _ in 0..<200 {
            if let port = try? String(contentsOf: portFile, encoding: .utf8).split(separator: "\n").first,
                let answer = try? await ask(port: port, "new?about:blank"),
                let tab = try? JSONSerialization.jsonObject(with: answer) as? [String: Any],
                let id = tab["id"] as? String,
                let socket = (tab["webSocketDebuggerUrl"] as? String).flatMap(URL.init(string:))
            {
                return Tab(id: id, socket: socket)
            }
            try await Task.sleep(for: .milliseconds(50))
        }
        throw Browser.Problem(description: "Chrome did not start. Set CHROME to its executable.")
    }

    func close(_ tab: Tab, isReusable: Bool) async {
        guard isReusable, let port = tab.socket.port, (try? await ask(port: "\(port)", "close/" + tab.id)) != nil else {
            return await quit()
        }
        await (isForFilms ? Self.idleForFilms : Self.idle).add(self)
    }

    private func ask(port: some StringProtocol, _ what: String) async throws -> Data {
        var request = URLRequest(url: URL(string: "http://127.0.0.1:\(port)/json/\(what)")!)
        request.httpMethod = "PUT"
        return try await URLSession.shared.data(for: request).0
    }

    /// Returns once Chrome is gone, so that no more of them run than there are tests with a browser.
    private func quit() async {
        try? lifeline.fileHandleForWriting.close()
        // Process.waitUntilExit sometimes misses the end and waits forever.
        for _ in 0..<300 where process.isRunning { try? await Task.sleep(for: .milliseconds(20)) }
        if process.isRunning { kill(process.processIdentifier, SIGKILL) }
    }

    private actor Idle {
        private var all: [Chrome] = []
        func take() -> Chrome? { all.popLast() }
        func add(_ chrome: Chrome) { all.append(chrome) }
    }
}
