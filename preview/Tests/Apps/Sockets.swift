import SwiftUI

/// Talks to a server over a web socket, keeps cookies, and hears why a request failed.
@main struct SocketsApp: App {
    var body: some Scene { WindowGroup { SocketsView() } }
}

struct SocketsView: View {
    @State private var lines: [String] = []
    @State private var socket: URLSessionWebSocketTask?

    var body: some View {
        VStack(spacing: 14) {
            ForEach(lines, id: \.self) { Text($0) }
            Button("Connect") { Task { await connect() } }
            Button("Hang up") { socket?.cancel(with: .normalClosure, reason: nil) }
            Button("Fail") { Task { await fail() } }
        }
    }
    private func connect() async {
        let socket = URLSession.shared.webSocketTask(with: URL(string: "wss://echo.test/chat")!)
        self.socket = socket
        socket.resume()
        do {
            try await socket.send(.string("hello"))
            try await socket.send(.data(Data([1, 2, 3])))
            while true {
                switch try await socket.receive() {
                case .string(let text): lines.append("Text \(text)")
                case .data(let data): lines.append("Data \(data.count)")
                @unknown default: break
                }
            }
        } catch { lines.append("Closed with \(socket.closeCode.rawValue)") }
    }
    private func fail() async {
        do {
            _ = try await URLSession.shared.data(from: URL(string: "http://localhost:1/none")!)
        } catch { lines.append(error.localizedDescription) }
        let cookie = HTTPCookie(properties: [.name: "id", .value: "7", .domain: "example.org", .path: "/"])!
        HTTPCookieStorage.shared.setCookie(cookie)
        let kept = HTTPCookieStorage.shared.cookies(for: URL(string: "https://example.org/a")!) ?? []
        lines.append("Cookies " + (HTTPCookie.requestHeaderFields(with: kept)["Cookie"] ?? "none"))
    }
}
