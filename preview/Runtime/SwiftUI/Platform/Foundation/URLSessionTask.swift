/// One request of a `URLSession`. The browser hands over what it loaded in one piece.
open class URLSessionTask: NSObject, @unchecked Sendable {
    public enum State: Int, Sendable { case running, suspended, canceling, completed }
    public static let defaultPriority: Float = 0.5, lowPriority: Float = 0.25, highPriority: Float = 0.75

    public let taskIdentifier: Int, originalRequest: URLRequest?
    public private(set) var currentRequest: URLRequest?, response: URLResponse?, error: (any Error)?
    public private(set) var state = State.suspended
    public var priority = defaultPriority, taskDescription: String?, earliestBeginDate: Date?,
        prefersIncrementalDelivery = true
    public var delegate: (any URLSessionTaskDelegate)?
    public private(set) var countOfBytesReceived: Int64 = 0, countOfBytesSent: Int64 = 0
    public var countOfBytesExpectedToReceive: Int64 { response?.expectedContentLength ?? -1 }
    public var countOfBytesExpectedToSend: Int64 { Int64(originalRequest?.httpBody?.count ?? 0) }
    public let progress = Progress(totalUnitCount: 100)

    // A session lives as long as it has something to do.
    private var session: URLSession?
    private let handler: URLSession.DataHandler?
    private var work: Task<Void, Never>?

    init(_ session: URLSession, _ id: Int, _ request: URLRequest, body: Data?, handler: URLSession.DataHandler?) {
        var request = request
        if let body { request.httpBody = body }
        (taskIdentifier, originalRequest, currentRequest) = (id, request, request)
        (self.session, self.handler) = (session, handler)
    }

    var listener: (any URLSessionTaskDelegate)? {
        delegate ?? session?.delegate as? any URLSessionTaskDelegate
    }
    open func resume() {
        guard state == .suspended else { return }
        state = .running
        guard work == nil else { return }
        work = Task { @MainActor in await self.run() }
    }
    open func suspend() { if state == .running { state = .suspended } }
    open func cancel() {
        guard state == .running || state == .suspended else { return }
        state = .canceling
        work?.cancel()
        _later(0) { self.end(nil, URLError.told(.cancelled, "cancelled", self.originalRequest?.url)) }
    }

    /// Subclasses that are more than one request do something else.
    func run() async {
        guard let session, let request = originalRequest else { return }
        let start = Date()
        do {
            let (data, response) = try await session.load(request)
            guard state != .canceling, state != .completed else { return }
            self.response = response
            if handler == nil, let data = data as Data?, let task = self as? URLSessionDataTask,
                let listener = listener as? any URLSessionDataDelegate
            {
                let answer = await withCheckedContinuation { k in
                    listener.urlSession(session, dataTask: task, didReceive: response) { k.resume(returning: $0) }
                }
                guard state != .canceling, state != .completed else { return }
                if answer == .cancel { return cancel() }
                received(data)
                if !data.isEmpty { listener.urlSession(session, dataTask: task, didReceive: data) }
            } else {
                received(data)
            }
            finish(data)
            let metrics = URLSessionTaskMetrics(request, response, from: start, count: Int64(data.count))
            listener?.urlSession(session, task: self, didFinishCollecting: metrics)
            end(data, nil)
        } catch {
            let isOffline = (error as? URLError)?.code == .cannotConnectToHost
            end(
                nil,
                isOffline ? URLError.told(.cannotConnectToHost, "Could not connect to the server.", request.url) : error
            )
        }
    }
    func received(_ data: Data) {
        countOfBytesReceived = Int64(data.count)
        countOfBytesSent = countOfBytesExpectedToSend
        progress.completedUnitCount = progress.totalUnitCount
    }
    /// Subclasses give what arrived to whoever wants it.
    func finish(_ data: Data) {}
    func end(_ data: Data?, _ error: (any Error)?) {
        guard state != .completed, let session else { return }
        self.error = error
        state = .completed
        if let handler {
            handler(data, data == nil ? nil : response, error)
        } else {
            listener?.urlSession(session, task: self, didCompleteWithError: error)
        }
        session.ended(self)
        self.session = nil
    }
    func owner() -> URLSession? { session }
}

open class URLSessionDataTask: URLSessionTask, @unchecked Sendable {}
public final class URLSessionUploadTask: URLSessionDataTask, @unchecked Sendable {}
/// Lets delegates build that name it. Pages have no plain connections, so no session makes one.
public final class URLSessionStreamTask: URLSessionTask, @unchecked Sendable {}
public final class URLSessionDownloadTask: URLSessionTask, @unchecked Sendable {
    static func store(_ data: Data) -> URL? {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(
            "CFNetworkDownload_\(UUID().uuidString).tmp")
        return (try? data.write(to: file)) == nil ? nil : file
    }
    public func cancel(byProducingResumeData f: @escaping @Sendable (Data?) -> Void) {
        cancel()
        f(nil)
    }
    override func finish(_ data: Data) {
        guard let session = owner(), let listener = (delegate ?? session.delegate) as? any URLSessionDownloadDelegate,
            let file = Self.store(data)
        else { return }
        let count = Int64(data.count)
        listener.urlSession(
            session, downloadTask: self, didWriteData: count, totalBytesWritten: count, totalBytesExpectedToWrite: count
        )
        listener.urlSession(session, downloadTask: self, didFinishDownloadingTo: file)
        try? FileManager.default.removeItem(at: file)
    }
}

/// When a request happened. The browser tells no more than that.
public final class URLSessionTaskMetrics: NSObject, @unchecked Sendable {
    public enum ResourceFetchType: Int, Sendable { case unknown, networkLoad, serverPush, localCache }
    public enum DomainResolutionProtocol: Int, Sendable { case unknown, udp, tcp, tls, https }
    public let transactionMetrics: [URLSessionTaskTransactionMetrics], taskInterval: DateInterval, redirectCount = 0
    init(_ request: URLRequest, _ response: HTTPURLResponse, from start: Date, count: Int64) {
        taskInterval = DateInterval(start: start, end: max(start, Date()))
        transactionMetrics = [URLSessionTaskTransactionMetrics(request, response, taskInterval, count)]
    }
}
public final class URLSessionTaskTransactionMetrics: NSObject, @unchecked Sendable {
    public let request: URLRequest, response: URLResponse?
    public let fetchStartDate: Date?, requestStartDate: Date?, requestEndDate: Date?, responseStartDate: Date?,
        responseEndDate: Date?
    public let domainLookupStartDate: Date? = nil, domainLookupEndDate: Date? = nil, connectStartDate: Date? = nil,
        connectEndDate: Date? = nil, secureConnectionStartDate: Date? = nil, secureConnectionEndDate: Date? = nil
    public let networkProtocolName: String? = nil, isProxyConnection = false, isReusedConnection = false
    public let resourceFetchType = URLSessionTaskMetrics.ResourceFetchType.networkLoad
    public let countOfRequestHeaderBytesSent: Int64 = 0, countOfRequestBodyBytesSent: Int64,
        countOfRequestBodyBytesBeforeEncoding: Int64, countOfResponseHeaderBytesReceived: Int64 = 0,
        countOfResponseBodyBytesReceived: Int64, countOfResponseBodyBytesAfterDecoding: Int64
    public let localAddress: String? = nil, localPort: Int? = nil, remoteAddress: String? = nil, remotePort: Int? = nil,
        isCellular = false, isExpensive = false, isConstrained = false, isMultipath = false
    public let domainResolutionProtocol = URLSessionTaskMetrics.DomainResolutionProtocol.unknown
    public let negotiatedTLSProtocolVersion: tls_protocol_version_t? = nil,
        negotiatedTLSCipherSuite: tls_ciphersuite_t? = nil
    init(_ request: URLRequest, _ response: URLResponse, _ time: DateInterval, _ count: Int64) {
        (self.request, self.response) = (request, response)
        (fetchStartDate, requestStartDate, requestEndDate) = (time.start, time.start, time.start)
        (responseStartDate, responseEndDate) = (time.end, time.end)
        let sent = Int64(request.httpBody?.count ?? 0)
        (countOfRequestBodyBytesSent, countOfRequestBodyBytesBeforeEncoding) = (sent, sent)
        (countOfResponseBodyBytesReceived, countOfResponseBodyBytesAfterDecoding) = (count, count)
    }
}
public struct tls_protocol_version_t: RawRepresentable, Hashable, Sendable {
    public var rawValue: UInt16
    public init(rawValue: UInt16) { self.rawValue = rawValue }
    public static let TLSv12 = Self(rawValue: 0x0303), TLSv13 = Self(rawValue: 0x0304)
}
public struct tls_ciphersuite_t: RawRepresentable, Hashable, Sendable {
    public var rawValue: UInt16
    public init(rawValue: UInt16) { self.rawValue = rawValue }
}
