/// A web socket of the browser. It sends its own pings, and pages cannot add headers to a connection.
public final class URLSessionWebSocketTask: URLSessionTask, @unchecked Sendable {
    public enum Message: Sendable { case data(Data), string(String) }
    public enum CloseCode: Int, Sendable {
        case invalid = 0, normalClosure = 1000, goingAway, protocolError, unsupportedData, noStatusReceived = 1005,
            abnormalClosure, invalidFramePayloadData, policyViolation, messageTooBig, mandatoryExtensionMissing,
            internalServerError, tlsHandshakeFailure = 1015
    }
    public var maximumMessageSize = 1_048_576
    public private(set) var closeCode = CloseCode.invalid, closeReason: Data?

    nonisolated(unsafe) private static var count = 0
    private var number: Int?, isOpen = false, opening: [CheckedContinuation<Void, Never>] = []

    private func ask(_ kind: String, _ what: String, _ body: Data = Data()) async throws -> (Int, String, Data) {
        guard let number else { throw URLError(.notConnectedToInternet) }
        return try await BrowserFetch.fetch(kind, "\(number) \(what)", [:], body)
    }

    override func run() async {
        guard let session = owner(), let request = originalRequest, let url = request.url else {
            return end(nil, URLError(.badURL))
        }
        Self.count += 1
        number = Self.count
        let wanted = (request.value(forHTTPHeaderField: "Sec-WebSocket-Protocol") ?? "").filter { $0 != " " }
        // Pages open sockets with these names, and iOS takes the plain ones, too.
        var address = url.absoluteString
        if address.hasPrefix("http") { address = "ws" + address.dropFirst(4) }
        do {
            let (_, spoken, _) = try await ask("SOCKET", address, Data(wanted.utf8))
            isOpen = true
            wake()
            (listener as? any URLSessionWebSocketDelegate)?.urlSession(
                session, webSocketTask: self, didOpenWithProtocol: spoken.isEmpty ? nil : spoken)
        } catch {
            wake()
            end(nil, state == .canceling ? URLError(.cancelled) : error)
        }
    }
    private func wake() {
        for one in opening { one.resume() }
        opening = []
    }
    /// Messages wait for the connection.
    private func opened() async throws {
        if !isOpen, state == .running || state == .suspended { await withCheckedContinuation { opening.append($0) } }
        guard isOpen, state == .running || state == .suspended else { throw error ?? URLError(.cancelled) }
    }

    public func send(_ message: Message) async throws {
        try await opened()
        switch message {
        case .string(let text): _ = try await ask("SOCKET-SEND", "text", Data(text.utf8))
        case .data(let data): _ = try await ask("SOCKET-SEND", "data", data)
        }
    }
    public func receive() async throws -> Message {
        try await opened()
        let (kind, reason, data) = try await ask("SOCKET-RECEIVE", "")
        if kind == 1 || kind == 2, data.count > maximumMessageSize {
            cancel(with: .messageTooBig, reason: nil)
            throw URLError(.dataLengthExceedsMaximum)
        }
        switch kind {
        case 1: return .string(String(decoding: data, as: UTF8.self))
        case 2: return .data(data)
        default:
            closed(kind, reason)
            throw error ?? URLError(.networkConnectionLost)
        }
    }
    private func closed(_ code: Int, _ reason: String) {
        guard state == .running || state == .suspended, let session = owner() else { return }
        (closeCode, closeReason) = (CloseCode(rawValue: code) ?? .invalid, Data(reason.utf8))
        (listener as? any URLSessionWebSocketDelegate)?.urlSession(
            session, webSocketTask: self, didCloseWith: closeCode, reason: closeReason)
        end(nil, closeCode == .abnormalClosure ? URLError(.networkConnectionLost) : nil)
    }
    public func sendPing(pongReceiveHandler: @escaping @Sendable ((any Error)?) -> Void) {
        Task { @MainActor in
            do {
                try await opened()
                pongReceiveHandler(nil)
            } catch { pongReceiveHandler(error) }
        }
    }
    public override func cancel() { cancel(with: .normalClosure, reason: nil) }
    public func cancel(with code: CloseCode, reason: Data?) {
        guard state == .running || state == .suspended else { return }
        (closeCode, closeReason) = (code, reason)
        if number != nil {
            Task { @MainActor in _ = try? await ask("SOCKET-CLOSE", "\(code.rawValue)", reason ?? Data()) }
        }
        super.cancel()
        wake()
    }

    public func send(_ message: Message, completionHandler f: @escaping @Sendable ((any Error)?) -> Void) {
        Task { @MainActor in
            do {
                try await send(message)
                f(nil)
            } catch { f(error) }
        }
    }
    public func receive(completionHandler f: @escaping @Sendable (Result<Message, any Error>) -> Void) {
        Task { @MainActor in
            do { f(.success(try await receive())) } catch { f(.failure(error)) }
        }
    }
}

public protocol URLSessionWebSocketDelegate: URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?)
    func urlSession(
        _ session: URLSession, webSocketTask: URLSessionWebSocketTask,
        didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?)
}
extension URLSessionWebSocketDelegate {
    public func urlSession(
        _ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?
    ) {}
    public func urlSession(
        _ session: URLSession, webSocketTask: URLSessionWebSocketTask,
        didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?
    ) {}
}
