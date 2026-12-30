import Foundation
import Scenarios
import Videos

/// One page in its own headless Chrome, driven over the DevTools protocol with real input events.
///
/// Time in the page is ours: see clock.js. It passes only while a function here lets it.
actor Browser {
    struct Problem: Error, CustomStringConvertible { let description: String }

    /// Whether the graphics device was lost since the page opened.
    var hasLostDevice: Bool {
        get async {
            // The browser says so late, once it has drawn all it was asked to.
            _ = try? await evaluate("import('/loader/gpu.js').then((gpu) => gpu.drawn()).then(() => 0)")
            return console.contains { $0.hasPrefix(Self.lostDevice) }
        }
    }
    private static let lostDevice = "The graphics device was lost"

    /// Runs Chrome until `lifeline` closes. The system closes it too when the tests are stopped halfway, so that no Chrome
    /// stays behind.
    private let process = Process(), lifeline = Pipe()
    private static let runner = """
        "$0" "$@" < /dev/null & chrome=$!
        read -r _
        kill $chrome; (sleep 5; kill -9 $chrome) 2> /dev/null & wait $chrome
        """
    private let profile: URL
    private var socket: URLSessionWebSocketTask?
    private var replies: [Int: CheckedContinuation<[String: Any], any Error>] = [:]
    private var lastID = 0
    private(set) var console: [String] = []
    private struct Recording {
        var film = Film()
        var frames: [Picture] = []
    }
    private var recording: Recording?
    /// Pixels per point in screenshots.
    static let scale = 2.0

    init(url: URL) async throws {
        profile = FileManager.default.temporaryDirectory.appendingPathComponent("swiftui-web-\(UUID().uuidString)")
        let chrome =
            ProcessInfo.processInfo.environment["CHROME"]
            ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
        process.executableURL = URL(fileURLWithPath: "/bin/sh")
        process.standardInput = lifeline
        process.arguments = [
            "-c", Self.runner, chrome, "--headless=new", "--remote-debugging-port=0", "--user-data-dir=" + profile.path,
            "--no-first-run",
            "--no-default-browser-check", "--disable-smooth-scrolling", "--window-size=900,1000",
            // Chrome would otherwise wait for someone to let it into the keychain.
            "--use-mock-keychain",
            // Chrome gives a page no other graphics device once its drawing process has stopped, until a person reloads
            // it, and after a few stops no page gets one.
            "--disable-domain-blocking-for-3d-apis", "--disable-gpu-process-crash-limit",
            "--force-device-scale-factor=\(Int(Self.scale))",
            "--force-color-profile=srgb", "--hide-scrollbars", "about:blank",
        ]
        process.standardOutput = FileHandle.nullDevice
        process.standardError = FileHandle.nullDevice
        try process.run()
        do { try await start(at: url) } catch {
            await close()
            throw error
        }
    }

    private func start(at url: URL) async throws {
        let page = try await pageSocket()
        let socket = URLSession.shared.webSocketTask(with: page)
        socket.maximumMessageSize = 64 << 20
        socket.resume()
        self.socket = socket
        Task { await self.listen(socket) }
        for domain in ["Page", "Runtime"] { try await send(domain + ".enable") }
        // The language decides formats, so it must not depend on the machine.
        let agent = try await evaluate("navigator.userAgent") as? String ?? ""
        try await send("Emulation.setUserAgentOverride", ["userAgent": agent, "acceptLanguage": "en-US"])
        try await send("Emulation.setTimezoneOverride", ["timezoneId": "UTC"])
        // Room for the phone at its full size, and the same appearance on every machine.
        try await send(
            "Emulation.setDeviceMetricsOverride",
            ["width": 900, "height": 1100, "deviceScaleFactor": Self.scale, "mobile": false])
        try await send(
            "Emulation.setEmulatedMedia", ["features": [["name": "prefers-color-scheme", "value": "light"]]])
        for script in ["clock", "inspect"] {
            let file = Bundle.module.url(forResource: script, withExtension: "js")!
            let source = try String(contentsOf: file, encoding: .utf8)
            try await send("Page.addScriptToEvaluateOnNewDocument", ["source": source])
        }
        try await open(url)
    }

    func close() async {
        socket?.cancel()
        try? lifeline.fileHandleForWriting.close()
        // Process.waitUntilExit sometimes misses the end and waits forever.
        for _ in 0..<300 where process.isRunning { try? await Task.sleep(for: .milliseconds(20)) }
        if process.isRunning { kill(process.processIdentifier, SIGKILL) }
        try? FileManager.default.removeItem(at: profile)
    }

    /// Loads a page and waits until the app has drawn something.
    func open(_ url: URL) async throws {
        try await send("Page.navigate", ["url": url.absoluteString])
        try await waitUntil("the app draws", seconds: 60) {
            try await self.isTrue("window.testClock != null && document.querySelector('#root > *') != null")
        }
        try await settle()
    }

    /// Loads the page again. A script that does it loses the page it runs in, sometimes before Chrome answers.
    func reload() async throws {
        guard let address = try await evaluate("location.href") as? String, let url = URL(string: address) else {
            throw Problem(description: "The page has no address")
        }
        try await open(url)
    }

    // MARK: Protocol

    private func pageSocket() async throws -> URL {
        let portFile = profile.appendingPathComponent("DevToolsActivePort")
        for _ in 0..<200 {
            if let port = try? String(contentsOf: portFile, encoding: .utf8).split(separator: "\n").first,
                let list = URL(string: "http://127.0.0.1:\(port)/json/list"),
                let (data, _) = try? await URLSession.shared.data(from: list),
                let pages = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]],
                let page = pages.first(where: { $0["type"] as? String == "page" }),
                let address = (page["webSocketDebuggerUrl"] as? String).flatMap(URL.init(string:))
            {
                return address
            }
            try await Task.sleep(for: .milliseconds(50))
        }
        throw Problem(description: "Chrome did not start. Set CHROME to its executable.")
    }

    private func listen(_ socket: URLSessionWebSocketTask) async {
        while let message = try? await socket.receive() {
            guard case .string(let text) = message,
                let reply = try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any]
            else { continue }
            if let id = reply["id"] as? Int, let waiting = replies.removeValue(forKey: id) {
                if let error = reply["error"] {
                    waiting.resume(throwing: Problem(description: "\(error)"))
                } else {
                    waiting.resume(returning: reply["result"] as? [String: Any] ?? [:])
                }
            } else if reply["method"] as? String == "Runtime.consoleAPICalled",
                let arguments = (reply["params"] as? [String: Any])?["args"] as? [[String: Any]]
            {
                let line = arguments.map { "\($0["value"] ?? "")" }.joined(separator: " ")
                console.append(line)
                // The app draws again on a new one. Many of these mean that the machine runs too many browsers.
                if line.hasPrefix(Self.lostDevice) { print(line) }
            }
        }
        for waiting in replies.values { waiting.resume(throwing: Problem(description: "Chrome closed the connection")) }
        replies = [:]
    }

    @discardableResult
    func send(_ method: String, _ parameters: [String: Any] = [:]) async throws -> [String: Any] {
        lastID += 1
        let id = lastID
        let data = try JSONSerialization.data(withJSONObject: ["id": id, "method": method, "params": parameters])
        guard let socket else { throw Problem(description: "Not connected") }
        return try await withCheckedThrowingContinuation { continuation in
            replies[id] = continuation
            Task {
                try? await Task.sleep(for: .seconds(30))
                self.giveUp(id, method)
            }
            socket.send(.string(String(decoding: data, as: UTF8.self))) { _ in }
        }
    }

    private func giveUp(_ id: Int, _ method: String) {
        replies.removeValue(forKey: id)?.resume(
            throwing: Problem(description: "Chrome did not answer \(method) in 30 s"))
    }

    func evaluate(_ script: String) async throws -> Any? {
        let reply = try await send(
            "Runtime.evaluate", ["expression": script, "returnByValue": true, "awaitPromise": true])
        if let failure = reply["exceptionDetails"] { throw Problem(description: "\(failure)") }
        return (reply["result"] as? [String: Any])?["value"]
    }

    func isTrue(_ script: String) async throws -> Bool { try await evaluate(script) as? Bool ?? false }

    /// Stops the process that draws. Chrome starts another, but what the page put into the old one is gone.
    func stopGraphics() async throws { try await send("Browser.crashGpuProcess") }

    // MARK: Reading the screen

    /// The text a person can see, in document order.
    func texts() async throws -> [String] {
        try await evaluate("[...document.querySelectorAll('#root p')].map(p => p.textContent)") as? [String] ?? []
    }

    /// The message of a crashed app or a failed build, or an empty string.
    func error() async throws -> String {
        try await evaluate("document.getElementById('error').textContent") as? String ?? ""
    }

    /// Lets time pass until nothing moves.
    func settle() async throws { _ = try await evaluate("testClock.settle()") }

    /// Lets time pass, and records every frame of it while filming.
    func advance(milliseconds: Double) async throws {
        guard recording?.frames.isEmpty == false else {
            _ = try await evaluate("testClock.advance(\(milliseconds))")
            return
        }
        for _ in 0..<max(1, Int((milliseconds * Double(Video.framesPerSecond) / 1000).rounded())) {
            _ = try await evaluate("testClock.advance(\(1000 / Double(Video.framesPerSecond)))")
            try await recordFrame()
        }
    }

    /// Waits for the machine, not for the app's clock: downloads and starting the app take real time.
    func waitUntil(
        _ what: String, seconds: Double = 15, _ condition: @Sendable () async throws -> Bool
    ) async throws {
        let end = Date().addingTimeInterval(seconds)
        while Date() < end {
            if try await condition() { return }
            _ = try? await evaluate("window.testClock?.advance(50)")
            try await Task.sleep(for: .milliseconds(10))
        }
        let shown = try await texts()
        throw Problem(description: "Timed out waiting until \(what). Error: \(try await error()). Visible: \(shown)")
    }

    func waitFor(_ text: String) async throws {
        try await waitUntil("“\(text)” shows") { try await self.texts().contains(text) }
    }

    func waitForNo(_ text: String) async throws {
        try await waitUntil("“\(text)” is gone") { try await !self.texts().contains(text) }
    }

    // MARK: Acting

    /// The centre of the topmost element matching a script that returns candidates, once nothing moves.
    private func find(_ what: String, _ candidates: String) async throws -> CGPoint {
        let script = "testClock.isMoving().then(moves => moves ? null : testInspect.reach(\(candidates)))"
        for _ in 0..<40 {
            if let place = try await evaluate(script) as? [Double] { return CGPoint(x: place[0], y: place[1]) }
            try await advance(milliseconds: 80)
        }
        throw Problem(description: "Cannot reach \(what). Visible: \(try await texts())")
    }

    fileprivate nonisolated func literal(_ text: String) -> String {
        String(decoding: try! JSONEncoder().encode(text), as: UTF8.self)
    }

    func place(of text: String) async throws -> CGPoint {
        try await find(
            "“\(text)”",
            "[...document.querySelectorAll('#root p')].filter(p => p.textContent === \(literal(text)))")
    }

    private func mouse(_ type: String, _ point: CGPoint, pressed: Bool = true) async throws {
        try await send(
            "Input.dispatchMouseEvent",
            [
                "type": type, "x": point.x, "y": point.y, "button": "left", "buttons": pressed ? 1 : 0,
                "clickCount": 1,
            ])
        try await rollIfRecording()
    }

    func tap(_ point: CGPoint) async throws {
        try await mouse("mousePressed", point)
        try await mouse("mouseReleased", point, pressed: false)
    }

    func tap(_ text: String) async throws { try await tap(place(of: text)) }

    /// The centre of a view by the label it gives to assistive technology.
    func place(ofLabel label: String) async throws -> CGPoint {
        let named = "[...document.querySelectorAll('#root [aria-label]')]"
        return try await find("the “\(label)” view", named + ".filter(e => e.ariaLabel === \(literal(label)))")
    }

    func tap(label: String) async throws { try await tap(place(ofLabel: label)) }

    /// The centre of something by the name people know it by: its label, its text or its placeholder.
    func place(named name: String) async throws -> CGPoint {
        try await find("“\(name)”", "testInspect.named(\(literal(name)))")
    }

    func waitToSee(_ name: String) async throws {
        try await waitUntil("“\(name)” shows", seconds: 5) {
            try await self.isTrue("testInspect.sees(\(self.literal(name)))")
        }
    }

    func waitNotToSee(_ name: String) async throws {
        try await waitUntil("“\(name)” is gone", seconds: 5) {
            try await self.isTrue("!testInspect.sees(\(self.literal(name)))")
        }
    }

    /// Does something that opens the browser's file picker, and picks files there.
    func pick(_ files: [URL], _ open: () async throws -> Void) async throws {
        try await send("Page.setInterceptFileChooserDialog", ["enabled": true])
        try await open()
        try await waitUntil("a file picker opens") {
            try await self.isTrue("document.querySelector('input[type=file]') !== null")
        }
        let input = try await send("Runtime.evaluate", ["expression": "document.querySelector('input[type=file]')"])
        let object = (input["result"] as? [String: Any])?["objectId"] as? String ?? ""
        try await send("DOM.setFileInputFiles", ["files": files.map(\.path), "objectId": object])
    }

    func pressReturn() async throws {
        for type in ["keyDown", "keyUp"] {
            try await send(
                "Input.dispatchKeyEvent",
                ["type": type, "key": "Enter", "code": "Enter", "windowsVirtualKeyCode": 13, "text": "\r"])
        }
    }

    /// Drags a slider's knob to a share of its length.
    func slide(_ name: String, to share: Double) async throws {
        guard let ends = try await evaluate("testInspect.slider(\(literal(name)))") as? [NSNumber] else {
            throw Problem(description: "There is no slider “\(name)”")
        }
        let e = ends.map(\.doubleValue)
        let start = CGPoint(x: e[0], y: e[1])
        try await drag(from: start, by: CGSize(width: e[2] + (e[3] - e[2]) * share - e[0], height: 0))
    }

    func scroll(_ distance: Double) async throws {
        guard let middle = try await evaluate("testInspect.middle()") as? [NSNumber] else { return }
        try await send(
            "Input.dispatchMouseEvent",
            [
                "type": "mouseWheel", "x": middle[0].doubleValue, "y": middle[1].doubleValue, "deltaX": 0,
                "deltaY": distance,
            ])
    }

    func setAppearance(dark: Bool) async throws {
        _ = try await evaluate(
            "(() => { const b = document.getElementById('dark'); "
                + "if ((b.getAttribute('aria-pressed') === 'true') !== \(dark)) b.click() })()")
    }

    func type(_ text: String, into placeholder: String) async throws {
        let fields =
            "[...document.querySelectorAll('#root input')].filter(i => i.placeholder === \(literal(placeholder)))"
        try await tap(find("the “\(placeholder)” field", fields))
        try await send("Input.insertText", ["text": text])
    }

    /// Presses at a point, moves in steps and calls `held` before letting go.
    func drag(
        from start: CGPoint, by offset: CGSize, after milliseconds: Double = 0, held: () async throws -> Void = {}
    ) async throws {
        try await mouse("mousePressed", start)
        if milliseconds > 0 { try await advance(milliseconds: milliseconds) }
        var point = start
        for step in 1...10 {
            point = CGPoint(
                x: start.x + offset.width * Double(step) / 10, y: start.y + offset.height * Double(step) / 10)
            try await mouse("mouseMoved", point)
            try await advance(milliseconds: 16)
        }
        try await held()
        try await mouse("mouseReleased", point, pressed: false)
    }

    /// The same place in the app's coordinates.
    func inApp(_ point: CGPoint) async throws -> CGPoint {
        let area = "document.getElementById('screen').getBoundingClientRect()"
        let corner = try await evaluate("[\(area).left, \(area).top]") as? [Double] ?? [0, 0]
        return CGPoint(x: point.x - corner[0], y: point.y - corner[1])
    }

    /// Two fingers, in the app's coordinates.
    func pinch(_ steps: [(CGPoint, CGPoint)]) async throws {
        for (i, step) in (steps + [steps.last!]).enumerated() {
            let kind = i == 0 ? 0 : i == steps.count ? 2 : 1
            _ = try await evaluate(
                """
                import('/loader/pointer.js').then((pointer) =>
                  pointer.sendPair(\(kind), [\(step.0.x), \(step.0.y)], [\(step.1.x), \(step.1.y)]))
                """)
            try await advance(milliseconds: 50)
        }
    }

    func choosePreview(_ name: String) async throws {
        _ = try await evaluate(
            """
            (() => {
              const s = document.getElementById('pick')
              s.selectedIndex = [...s.options].findIndex(o => o.text === \(literal(name)))
              s.dispatchEvent(new Event('change', { bubbles: true }))
            })()
            """)
    }
}

// MARK: Recording

extension Browser {
    func layout() async throws -> ScreenLayout {
        let found = try await evaluate("testInspect.layout()") as? [[String: Any]] ?? []
        return ScreenLayout(
            found.map {
                ScreenLayout.Item(
                    kind: $0["kind"] as? String ?? "", name: $0["name"] as? String ?? "",
                    frame: ($0["frame"] as? [NSNumber] ?? []).map(\.doubleValue))
            })
    }

    /// Where the app's screen begins on the page.
    func corner() async throws -> CGPoint {
        let script = "(r => [r.left, r.top])(document.querySelector('#root').getBoundingClientRect())"
        guard let corner = try await evaluate(script) as? [NSNumber] else {
            throw Problem(description: "The page shows no app")
        }
        return CGPoint(x: corner[0].intValue, y: corner[1].intValue)
    }

    /// A PNG of the app's screen, without the bezel, status bar and home indicator.
    func screenshot(scale: Double = 1) async throws -> Data {
        let r = (try await evaluate("testInspect.prepareScreenshot()") as? [NSNumber] ?? []).map(\.doubleValue)
        let clip = ["x": r[0], "y": r[1], "width": r[2], "height": r[3], "scale": scale]
        let reply = try await send(
            "Page.captureScreenshot", ["format": "png", "clip": clip, "optimizeForSpeed": true])
        guard let data = (reply["data"] as? String).flatMap({ Data(base64Encoded: $0) }) else {
            throw Problem(description: "Chrome sent no picture")
        }
        // Chrome reports a lost device after the frame that it left empty, which may be the one in this picture.
        guard try await isTrue("testInspect.isStillShown()") else { return try await screenshot(scale: scale) }
        return data
    }

    /// Records everything that moves from the first press of an action until it all stands still.
    /// Returns where things are in every frame, and the frames themselves.
    func film(_ action: () async throws -> Void) async throws -> (film: Film, frames: [Picture]) {
        _ = try await evaluate("testInspect.startFilm()")
        recording = Recording()
        defer { recording = nil }
        try await action()
        try await rollIfRecording()
        // Things often start to move a moment after the press.
        let earliest = (recording?.frames.count ?? 0) + Video.framesPerSecond / 6
        while let recording, recording.frames.count < earliest + 3 * Video.framesPerSecond {
            if recording.frames.count > earliest,
                try await isTrue("testClock.isMoving().then(moves => !moves)")
            {
                break
            }
            try await advance(milliseconds: 1000 / Double(Video.framesPerSecond))
        }
        let result = recording!
        recording = nil
        try await settle()
        return (result.film, result.frames)
    }

    /// Looking for what to press takes time that is not part of a recording, so the press starts it.
    private func rollIfRecording() async throws {
        if recording?.frames.isEmpty == true { try await recordFrame() }
    }

    private func recordFrame() async throws {
        guard let time = recording.map({ $0.frames.count * 1000 / Video.framesPerSecond }) else { return }
        let shapes = try await evaluate("testInspect.filmFrame()") as? [[String: Any]] ?? []
        for shape in shapes {
            recording?.film.add(
                name: shape["name"] as? String ?? "",
                Film.Moment(
                    time: time, frame: (shape["frame"] as? [NSNumber] ?? []).map(\.doubleValue),
                    opacity: (shape["opacity"] as? NSNumber)?.doubleValue ?? 1,
                    color: shape["color"] as? String ?? ""))
        }
        guard let picture = Picture(png: try await screenshot(scale: 1 / Self.scale)) else {
            throw Problem(description: "Chrome sent a broken picture")
        }
        recording?.frames.append(picture)
    }
}
