import Foundation
import PreviewServer
import Testing

@Suite struct ServerTests {
    let server: Server
    let port = UInt16.random(in: 41000..<49000)
    private struct NoBrowser: Error {}

    init() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: folder.appending(path: "site"), withIntermediateDirectories: true)
        try "<html lang=\"en\">hello".write(
            to: folder.appending(path: "site/index.html"), atomically: true, encoding: .utf8)
        try "secret".write(to: folder.appending(path: "secret.txt"), atomically: true, encoding: .utf8)
        server = try Server(folder.appending(path: "site"), port: port) { throw NoBrowser() }
    }

    /// Sends a raw request, since URLSession tidies paths and headers.
    private func status(_ path: String, host: String, _ more: [String] = []) throws -> String {
        let curl = Process()
        let pipe = Pipe()
        curl.executableURL = URL(fileURLWithPath: "/usr/bin/curl")
        curl.arguments =
            [
                "-s", "--retry", "5", "--retry-connrefused", "--retry-delay", "1", "--path-as-is", "-o", "/dev/null",
                "-w",
                "%{http_code}", "-H", "Host: \(host)", "http://127.0.0.1:\(port)\(path)",
            ] + more
        curl.standardOutput = pipe
        try curl.run()
        return String(decoding: pipe.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
    }

    @Test func servesThePage() throws { #expect(try status("/", host: "localhost") == "200") }

    @Test func refusesOtherHostNames() throws {
        #expect(try status("/", host: "example.com") == "403")
    }

    @Test func staysInsideItsFolder() throws {
        #expect(try status("/../secret.txt", host: "localhost") == "404")
        #expect(try status("/%2e%2e/secret.txt", host: "localhost") == "404")
    }

    /// Otherwise any site a person visits could use the app that they are working on.
    @Test func otherSitesCannotUseTheApp() throws {
        let question = ["--data", #"["describe"]"#]
        #expect(try status("/__ask", host: "localhost", question) == "409")
        #expect(try status("/__events", host: "localhost", ["-H", "Sec-Fetch-Site: cross-site"]) == "403")
        #expect(try status("/__ask", host: "localhost", question + ["-H", "Origin: https://example.com"]) == "403")
        #expect(
            try status("/__answer?1", host: "localhost", question + ["-H", "Origin: https://example.com"]) == "403")
    }

    /// Otherwise a command right after an edit would use the app from before it.
    @Test func questionsWaitForTheBuild() async throws {
        server.tellBuilding()
        async let answer = status("/__ask", host: "localhost", ["--max-time", "10", "--data", #"["describe"]"#])
        async let early = status(
            "/__ask", host: "localhost", ["--max-time", "1", "--retry", "0", "--data", #"["describe"]"#])
        #expect(try await early == "000")
        server.tell(error: "Something is missing")
        #expect(try await answer == "409")
    }

    /// Browsers stop a page behind other windows, and a command would wait for it in vain.
    @Test func aPageWithoutAWindowAnswersForACoveredOne() async throws {
        let port = port - 1000
        let address = "http://localhost:\(port)"
        /// Connects like a page and gives the same answer to every question.
        @Sendable func page(_ query: String, answering answer: String) async throws {
            let events = try await URLSession.shared.bytes(from: URL(string: address + "/__events" + query)!).0
            for try await line in events.lines {
                guard let id = line.firstMatch(of: /"id":(\d+)/)?.1 else { continue }
                var request = URLRequest(url: URL(string: address + "/__answer?\(id)")!)
                request.httpMethod = "POST"
                request.setValue(address, forHTTPHeaderField: "Origin")
                request.httpBody = Data(answer.utf8)
                _ = try await URLSession.shared.data(for: request)
            }
        }
        let server = try Server(FileManager.default.temporaryDirectory, port: port) {
            _ = Task { try await page("?hidden", answering: #"{"text":"hidden"}"#) }
        }
        let covered = Task { try await page("", answering: #""covered""#) }
        server.tell(error: nil, opensPage: true)
        func ask() async throws -> String {
            var request = URLRequest(url: URL(string: address + "/__ask")!)
            request.httpMethod = "POST"
            request.httpBody = Data(#"["describe"]"#.utf8)
            return try await String(decoding: URLSession.shared.data(for: request).0, as: UTF8.self)
        }
        // Both at once share one browser.
        async let (first, second) = (ask(), ask())
        #expect(try await [first, second] == Array(repeating: #"{"text":"hidden"}"#, count: 2))
        covered.cancel()

        // Somebody opens a page to watch.
        let watched = Task { try await page("?opened", answering: #"{"text":"watched"}"#) }
        try await Task.sleep(for: .seconds(1))
        #expect(try await ask() == #"{"text":"watched"}"#)
        watched.cancel()
    }
}
