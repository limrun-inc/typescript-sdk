import Foundation
import Network

/// Serves the built page on this machine only, and tells open pages when to reload.
public final class Server: @unchecked Sendable {
    let dir: URL, listener: NWListener, q = DispatchQueue(label: "server")
    /// Open pages, the newest last.
    private var pages: [NWConnection] = []
    /// The page without a window. The command line keeps to it, so that the app does not change under its hands, until
    /// somebody opens a page to watch.
    private var hiddenPage: NWConnection?, usesHidden = false
    private let openHiddenPage: () throws -> Void
    /// The lines of the app for places in its code, as the page asks when the app stopped.
    private let lines: ([Int]) -> [String]
    /// What the pages know of the last build, as JSON.
    private var state = Data("{}".utf8)
    /// Who waits for a page to answer, by the number of the question.
    private var waiting: [Int: (Int, Data) -> Void] = [:], lastQuestion = 0
    /// Questions for the app of the next build.
    private var held: [() -> Void] = []
    private var isBuilding = false
    /// The page is about to load, and connects when it does.
    private var isReloading = false
    /// Tells the waits for a page apart.
    private var lastWait = 0
    /// Why there is nothing to open, if the last build failed.
    private var failure: String?
    /// Whether the last build has everything that is in the files now.
    private var isCurrent: () -> Bool = { true }
    public init(
        _ d: URL, port: UInt16, lines: @escaping ([Int]) -> [String] = { _ in [] },
        openHiddenPage: @escaping () throws -> Void
    ) throws {
        self.lines = lines
        self.openHiddenPage = openHiddenPage
        dir = d.standardizedFileURL
        let p = NWParameters.tcp
        p.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: port)!)
        p.allowLocalEndpointReuse = true
        listener = try NWListener(using: p)
        listener.newConnectionHandler = { c in
            c.start(queue: self.q)
            self.read(c, Data())
        }
        let (isKnown, outcome) = (DispatchSemaphore(value: 0), Outcome())
        listener.stateUpdateHandler = {
            switch $0 {
            case .failed(let error): outcome.error = error
            case .ready: break
            default: return
            }
            isKnown.signal()
        }
        listener.start(queue: q)
        isKnown.wait()
        if let error = outcome.error {
            throw error == .posix(.EADDRINUSE) ? PortProblem.isTaken(port) : PortProblem.other(port, error)
        }
    }
    private final class Outcome: @unchecked Sendable { var error: NWError? }
    public enum PortProblem: Error, CustomStringConvertible {
        case isTaken(UInt16), other(UInt16, NWError)
        public var description: String {
            switch self {
            case .isTaken(let port): "Port \(port) is taken. Choose another with --port."
            case .other(let port, let error): "Cannot use port \(port): \(error)"
            }
        }
    }
    /// Tells open pages that a build has started. `isCurrent` says later whether it still matches the files.
    public func tellBuilding(isCurrent: @escaping @Sendable () -> Bool = { true }) {
        q.async {
            self.isBuilding = true
            self.isCurrent = isCurrent
            self.send(Data(#"{"building":true}"#.utf8))
        }
    }
    /// Tells open pages how a build went. If it worked, they load it. `opensPage` says that somebody is about to open
    /// one, which questions then wait for.
    public func tell(error: String?, warnings: [String] = [], opensPage: Bool = false) {
        q.async {
            var state: [String: Any] = ["warnings": warnings]
            state["error"] = error
            self.state = try! JSONSerialization.data(withJSONObject: state)
            self.send(error == nil ? Data(#"{"reload":true}"#.utf8) : self.state)
            self.isBuilding = false
            self.failure = error
            if error == nil { self.awaitPage(isOpen: !opensPage) }
            self.release()
        }
    }

    /// Opens a page without a window for the command line, and carries out the words there from now on.
    private func askHidden(_ words: [String], _ reply: @escaping (Int, Data) -> Void) {
        let isComing = usesHidden && isReloading
        usesHidden = true
        if hiddenPage == nil, !isComing {
            do { try openHiddenPage() } catch {
                return reply(409, Data("No page is open, and none could be opened: \(error)".utf8))
            }
            awaitPage(isOpen: false)
        }
        askWhenHiddenCame(words, reply)
    }
    private func askWhenHiddenCame(_ words: [String], _ reply: @escaping (Int, Data) -> Void) {
        if hiddenPage != nil { return ask(words, reply) }
        if isBuilding || isReloading { return held.append { self.askWhenHiddenCame(words, reply) } }
        reply(504, Data("The browser did not open the page in 20 seconds.".utf8))
    }

    /// Holds questions until the page that loads again has connected, or for a while if somebody closed it.
    private func awaitPage(isOpen: Bool = true) {
        guard !pages.isEmpty || !isOpen else { return }
        isReloading = true
        lastWait += 1
        let wait = lastWait
        q.asyncAfter(deadline: .now() + 20) { if self.isReloading, self.lastWait == wait { self.pageCame() } }
    }
    private func pageCame() {
        isReloading = false
        release()
    }
    private func release() {
        let questions = held
        held = []
        for question in questions { question() }
    }
    private func send(_ json: Data, to some: [NWConnection]? = nil) {
        for c in some ?? pages {
            c.send(content: Data("data: ".utf8) + json + Data("\n\n".utf8), completion: .idempotent)
        }
    }

    private static let mostBytes = 64 << 20
    /// The value of a header. Names of headers have no case.
    private static func value(_ name: String, in lines: [String]) -> String {
        lines.first { $0.lowercased().hasPrefix(name + ":") }?.dropFirst(name.count + 1)
            .trimmingCharacters(in: .whitespaces) ?? ""
    }
    private func read(_ c: NWConnection, _ had: Data) {
        c.receive(minimumIncompleteLength: 1, maximumLength: 1 << 20) { d, _, end, err in
            let all = had + (d ?? Data())
            if let r = all.range(of: Data("\r\n\r\n".utf8)) {
                let lines = String(decoding: all[..<r.lowerBound], as: UTF8.self).components(separatedBy: "\r\n")
                let body = all[r.upperBound...]
                if body.count >= Int(Self.value("content-length", in: lines)) ?? 0 {
                    return self.answer(c, lines, Data(body))
                }
            }
            if end || err != nil || all.count > Self.mostBytes { c.cancel() } else { self.read(c, all) }
        }
    }

    /// Lets the newest page carry out words of the command line, and passes on what it answers.
    private func ask(_ words: [String], _ reply: @escaping (Int, Data) -> Void) {
        if isBuilding || isReloading || !isCurrent() { return held.append { self.ask(words, reply) } }
        // What a person pointed at is known to the page that they look at.
        let isAboutPerson = words == ["inspect"]
        let watched = pages.last { $0 !== hiddenPage }
        guard let page = usesHidden && !(isAboutPerson && watched != nil) ? hiddenPage : watched else {
            if let failure { return reply(409, Data(failure.utf8)) }
            return askHidden(words, reply)
        }
        if words == ["restart"] {
            send(Data(#"{"restart":true}"#.utf8), to: [page])
            awaitPage()
            return ask(["describe"], reply)
        }
        lastQuestion += 1
        let id = lastQuestion
        waiting[id] = { code, answer in
            // Browsers stop pages that nobody can see.
            if answer == Data(#""covered""#.utf8) { self.askHidden(words, reply) } else { reply(code, answer) }
        }
        q.asyncAfter(deadline: .now() + 20) {
            self.waiting.removeValue(forKey: id)?(504, Data("The page did not answer in 20 seconds.".utf8))
        }
        send(
            try! JSONSerialization.data(withJSONObject: ["ask": ["id": id, "words": words] as [String: Any]]),
            to: [page])
    }

    private func answer(_ c: NWConnection, _ lines: [String], _ received: Data) {
        let parts = lines[0].split(separator: " ")
        let host = Self.value("host", in: lines)
        func reply(_ code: String, _ type: String, _ body: Data) {
            c.send(
                content: Data(
                    "HTTP/1.1 \(code)\r\nContent-Type: \(type)\r\nContent-Length: \(body.count)\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n"
                        .utf8) + body, completion: .contentProcessed { _ in c.cancel() })
        }
        // Other names for this machine would let a remote site read the page.
        guard parts.count > 1, parts[1].hasPrefix("/"),
            ["localhost", "127.0.0.1"].contains(host.split(separator: ":").first.map(String.init) ?? "")
        else { return reply("403 Forbidden", "text/plain", Data()) }
        let address = parts[1].split(separator: "?", maxSplits: 1)
        var path = String(address[0]).removingPercentEncoding ?? "/"
        if parts[0] == "POST" {
            // Browsers name the site that sends something. The command line does not.
            let origin = Self.value("origin", in: lines)
            if path == "/__ask", origin.isEmpty {
                guard let words = try? JSONDecoder().decode([String].self, from: received) else {
                    return reply("400 Bad Request", "text/plain", Data())
                }
                return ask(words) { reply("\($0) Answer", "application/json", $1) }
            }
            if path == "/__answer", origin == "http://" + host, address.count > 1, let id = Int(address[1]) {
                waiting.removeValue(forKey: id)?(200, received)
                return reply("204 No Content", "text/plain", Data())
            }
            if path == "/__lines", origin == "http://" + host,
                let places = try? JSONDecoder().decode([Int].self, from: received)
            {
                return reply("200 OK", "application/json", try! JSONEncoder().encode(self.lines(places)))
            }
        }
        guard parts[0] == "GET" else { return reply("403 Forbidden", "text/plain", Data()) }
        if path == "/__events" {
            // Another site could otherwise pass for a page here, and commands would wait for it.
            guard ["", "same-origin"].contains(Self.value("sec-fetch-site", in: lines)) else {
                return reply("403 Forbidden", "text/plain", Data())
            }
            let kind = address.count > 1 ? address[1] : ""
            let isHidden = kind == "hidden"
            pages.append(c)
            if isHidden { hiddenPage = c }
            if kind == "opened" { usesHidden = false }
            c.stateUpdateHandler = { s in
                switch s {
                case .cancelled, .failed:
                    self.pages.removeAll { $0 === c }
                    if self.hiddenPage === c { self.hiddenPage = nil }
                default: break
                }
            }
            c.send(
                content: Data(
                    "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-store\r\n\r\n".utf8
                ), completion: .idempotent)
            send(state, to: [c])
            if isReloading, isHidden == usesHidden { pageCame() }
            c.receive(minimumIncompleteLength: 1, maximumLength: 1) { _, _, _, _ in c.cancel() }
            return
        }
        if path.hasSuffix("/") { path += "index.html" }
        let f = dir.appendingPathComponent(path).standardizedFileURL
        guard f.path.hasPrefix(dir.path + "/"), var body = try? Data(contentsOf: f) else {
            return reply("404 Not Found", "text/plain", Data("Not found".utf8))
        }
        if f.lastPathComponent == "index.html" {
            body = Data(
                String(decoding: body, as: UTF8.self).replacingOccurrences(
                    of: "<html lang=\"en\">", with: "<html lang=\"en\" data-live=\"1\">"
                ).utf8)
        }
        let types = [
            "html": "text/html; charset=utf-8", "js": "text/javascript", "css": "text/css", "wasm": "application/wasm",
            "json": "application/json", "svg": "image/svg+xml", "png": "image/png", "jpg": "image/jpeg",
            "jpeg": "image/jpeg", "gif": "image/gif", "webp": "image/webp", "ttf": "font/ttf", "otf": "font/otf",
        ]
        reply("200 OK", types[f.pathExtension] ?? "text/plain; charset=utf-8", body)
    }
}
