import Testing

@Suite struct SocketTests {
    /// A web socket that sends back what it gets, in place of a server.
    private let echo = """
        window.WebSocket = class {
          static OPEN = 1
          readyState = 0
          protocol = ''
          constructor() { setTimeout(() => { this.readyState = 1; this.onopen() }) }
          send(data) {
            const back = typeof data === 'string' ? data.toUpperCase() : new Uint8Array(data).buffer
            setTimeout(() => this.onmessage({ data: back }))
          }
          close(code, reason) { this.readyState = 3; setTimeout(() => this.onclose({ code, reason })) }
        }
        """

    @Test func appsTalkOverSocketsAndHearOfFailures() async throws {
        try await withApp("Tests/Apps/Sockets.swift") { page in
            try await page.waitFor("Connect")
            _ = try await page.evaluate(echo + "; 0")
            try await page.tap("Connect")
            try await page.waitFor("Text HELLO")
            try await page.waitFor("Data 3")
            try await page.tap("Hang up")
            try await page.waitFor("Closed with 1000")
            // The words of iOS.
            try await page.tap("Fail")
            try await page.waitFor("Could not connect to the server.")
            try await page.waitFor("Cookies id=7")
        }
    }
}
