public final class URLSessionConfiguration: NSObject, @unchecked Sendable {
    public static var `default`: URLSessionConfiguration { .init() }
    public static var ephemeral: URLSessionConfiguration { .init() }
    public static func background(withIdentifier: String) -> URLSessionConfiguration { .init() }
    public var httpAdditionalHeaders: [AnyHashable: Any]?, urlCache: URLCache? = .shared, identifier: String?
    /// Asked before the network.
    public var protocolClasses: [AnyClass]?
    // The browser decides about these. It keeps its cookies and passwords to itself, so the app's stores start empty.
    public var httpCookieStorage: HTTPCookieStorage? = .shared, urlCredentialStorage: URLCredentialStorage? = .shared,
        httpCookieAcceptPolicy = HTTPCookie.AcceptPolicy.onlyFromMainDocumentDomain
    public var timeoutIntervalForRequest = 60.0, timeoutIntervalForResource = 604800.0, waitsForConnectivity = false,
        requestCachePolicy = URLRequest.CachePolicy.useProtocolCachePolicy, httpMaximumConnectionsPerHost = 6,
        allowsCellularAccess = true, allowsExpensiveNetworkAccess = true, allowsConstrainedNetworkAccess = true,
        httpShouldUsePipelining = false, httpShouldSetCookies = true,
        networkServiceType = URLRequest.NetworkServiceType.default, isDiscretionary = false,
        sessionSendsLaunchEvents = false
}

public final class URLSession: NSObject, @unchecked Sendable {
    public enum ResponseDisposition: Int, Sendable { case cancel, allow, becomeDownload, becomeStream }
    public enum AuthChallengeDisposition: Int, Sendable {
        case useCredential, performDefaultHandling, cancelAuthenticationChallenge, rejectProtectionSpace
    }
    public enum DelayedRequestDisposition: Int, Sendable { case continueLoading, useNewRequest, cancel }

    public static let shared = URLSession(configuration: .default)
    public let configuration: URLSessionConfiguration, delegateQueue: OperationQueue
    public private(set) var delegate: (any URLSessionDelegate)?
    public var sessionDescription: String?
    private var tasks: [URLSessionTask] = [], isInvalid = false, count = 0

    public init(
        configuration: URLSessionConfiguration, delegate: (any URLSessionDelegate)? = nil,
        delegateQueue: OperationQueue? = nil
    ) {
        self.configuration = configuration
        self.delegate = delegate
        self.delegateQueue = delegateQueue ?? OperationQueue()
    }

    // MARK: Tasks

    private func add<T: URLSessionTask>(_ make: (Int) -> T) -> T {
        count += 1
        let task = make(count)
        if isInvalid { Host.warn("A task was made in a URLSession that was invalidated") }
        tasks.append(task)
        (delegate as? any URLSessionTaskDelegate)?.urlSession(self, didCreateTask: task)
        return task
    }
    func ended(_ task: URLSessionTask) {
        tasks.removeAll { $0 === task }
        if isInvalid, tasks.isEmpty { retire() }
    }
    private func retire() {
        delegate?.urlSession(self, didBecomeInvalidWithError: nil)
        delegate = nil
    }
    public func finishTasksAndInvalidate() {
        isInvalid = true
        if tasks.isEmpty { retire() }
    }
    public func invalidateAndCancel() {
        isInvalid = true
        for task in tasks { task.cancel() }
        if tasks.isEmpty { retire() }
    }
    public func getAllTasks(completionHandler f: @escaping @Sendable ([URLSessionTask]) -> Void) { f(tasks) }
    public var allTasks: [URLSessionTask] { get async { tasks } }
    public func reset(completionHandler f: @escaping @Sendable () -> Void) { f() }
    public func flush(completionHandler f: @escaping @Sendable () -> Void) { f() }

    public typealias DataHandler = @Sendable (Data?, URLResponse?, (any Error)?) -> Void
    public func dataTask(with u: URL) -> URLSessionDataTask { dataTask(with: URLRequest(url: u)) }
    public func dataTask(with r: URLRequest) -> URLSessionDataTask {
        add { URLSessionDataTask(self, $0, r, body: nil, handler: nil) }
    }
    public func dataTask(with u: URL, completionHandler f: @escaping DataHandler) -> URLSessionDataTask {
        dataTask(with: URLRequest(url: u), completionHandler: f)
    }
    public func dataTask(with r: URLRequest, completionHandler f: @escaping DataHandler) -> URLSessionDataTask {
        add { URLSessionDataTask(self, $0, r, body: nil, handler: f) }
    }
    public func uploadTask(with r: URLRequest, from d: Data) -> URLSessionUploadTask {
        add { URLSessionUploadTask(self, $0, r, body: d, handler: nil) }
    }
    public func uploadTask(with r: URLRequest, from d: Data?, completionHandler f: @escaping DataHandler)
        -> URLSessionUploadTask
    { add { URLSessionUploadTask(self, $0, r, body: d, handler: f) } }
    public func uploadTask(with r: URLRequest, fromFile file: URL) -> URLSessionUploadTask {
        add { URLSessionUploadTask(self, $0, r, body: try? Data(contentsOf: file), handler: nil) }
    }
    public func uploadTask(with r: URLRequest, fromFile file: URL, completionHandler f: @escaping DataHandler)
        -> URLSessionUploadTask
    { uploadTask(with: r, from: try? Data(contentsOf: file), completionHandler: f) }
    /// The page sends a body in one piece, so the stream of the request is read to its end first.
    public func uploadTask(withStreamedRequest r: URLRequest) -> URLSessionUploadTask {
        let stream = r.httpBodyStream
        return add { URLSessionUploadTask(self, $0, r, body: stream.map(allOf) ?? r.httpBody, handler: nil) }
    }
    private func allOf(_ stream: InputStream) -> Data {
        var all = Data()
        var part = [UInt8](repeating: 0, count: 65536)
        stream.open()
        defer { stream.close() }
        while case let count = stream.read(&part, maxLength: part.count), count > 0 { all += part[..<count] }
        return all
    }
    public func webSocketTask(with u: URL) -> URLSessionWebSocketTask { webSocketTask(with: URLRequest(url: u)) }
    public func webSocketTask(with u: URL, protocols: [String]) -> URLSessionWebSocketTask {
        var request = URLRequest(url: u)
        request.setValue(protocols.joined(separator: ", "), forHTTPHeaderField: "Sec-WebSocket-Protocol")
        return webSocketTask(with: request)
    }
    public func webSocketTask(with r: URLRequest) -> URLSessionWebSocketTask {
        add { URLSessionWebSocketTask(self, $0, r, body: nil, handler: nil) }
    }
    /// Fails, because a download that is cancelled never says how to go on with it.
    public func downloadTask(withResumeData data: Data) -> URLSessionDownloadTask {
        var nowhere = URLRequest(url: URL(filePath: "/"))
        nowhere.url = nil
        return downloadTask(with: nowhere)
    }
    public func downloadTask(with u: URL) -> URLSessionDownloadTask { downloadTask(with: URLRequest(url: u)) }
    public func downloadTask(with r: URLRequest) -> URLSessionDownloadTask {
        add { URLSessionDownloadTask(self, $0, r, body: nil, handler: nil) }
    }
    public func downloadTask(
        with u: URL, completionHandler f: @escaping @Sendable (URL?, URLResponse?, (any Error)?) -> Void
    ) -> URLSessionDownloadTask { downloadTask(with: URLRequest(url: u), completionHandler: f) }
    public func downloadTask(
        with r: URLRequest, completionHandler f: @escaping @Sendable (URL?, URLResponse?, (any Error)?) -> Void
    ) -> URLSessionDownloadTask {
        add {
            URLSessionDownloadTask(self, $0, r, body: nil) { data, response, error in
                guard let data, let file = URLSessionDownloadTask.store(data) else { return f(nil, response, error) }
                f(file, response, nil)
                try? FileManager.default.removeItem(at: file)
            }
        }
    }

    // MARK: Without tasks

    /// What the browser gets for a request.
    func load(_ r: URLRequest) async throws -> (Data, HTTPURLResponse) {
        guard let u = r.url else { throw URLError(.badURL) }
        var headers = r.allHTTPHeaderFields ?? [:]
        for (key, value) in configuration.httpAdditionalHeaders ?? [:] {
            if let key = key as? String, headers[key] == nil { headers[key] = "\(value)" }
        }
        var asked = r
        asked.allHTTPHeaderFields = headers
        if let answer = try await URLProtocol.answer(asked, configuration.protocolClasses) { return answer }
        let (status, head, data) = try await BrowserFetch.fetch(
            r.httpMethod ?? "GET", u.absoluteString, headers, r.httpBody ?? Data())
        var fields: [String: String] = [:]
        for l in head.split(separator: "\n") {
            let p = l.split(separator: ":", maxSplits: 1)
            if p.count == 2 { fields[String(p[0])] = p[1].trimmingCharacters(in: .whitespaces) }
        }
        return (data, HTTPURLResponse(url: u, statusCode: status, httpVersion: nil, headerFields: fields)!)
    }
    public func data(from u: URL) async throws -> (Data, URLResponse) { try await load(URLRequest(url: u)) }
    public func data(for r: URLRequest) async throws -> (Data, URLResponse) { try await load(r) }
    public func data(from u: URL, delegate: (any URLSessionTaskDelegate)? = nil) async throws -> (Data, URLResponse) {
        try await data(for: URLRequest(url: u), delegate: delegate)
    }
    public func data(for r: URLRequest, delegate: (any URLSessionTaskDelegate)? = nil) async throws -> (
        Data, URLResponse
    ) { try await load(r) }
    public func upload(for r: URLRequest, from d: Data, delegate: (any URLSessionTaskDelegate)? = nil) async throws -> (
        Data, URLResponse
    ) {
        var q = r
        q.httpBody = d
        return try await load(q)
    }
    public func download(from u: URL, delegate: (any URLSessionTaskDelegate)? = nil) async throws -> (URL, URLResponse)
    {
        try await download(for: URLRequest(url: u), delegate: delegate)
    }
    public func download(for r: URLRequest, delegate: (any URLSessionTaskDelegate)? = nil) async throws -> (
        URL, URLResponse
    ) {
        let (data, response) = try await load(r)
        guard let file = URLSessionDownloadTask.store(data) else { throw URLError(.cannotCreateFile) }
        return (file, response)
    }

    // MARK: Combine

    public func dataTaskPublisher(for u: URL) -> AnyPublisher<(data: Data, response: URLResponse), URLError> {
        dataTaskPublisher(for: URLRequest(url: u))
    }
    public func dataTaskPublisher(for r: URLRequest) -> AnyPublisher<(data: Data, response: URLResponse), URLError> {
        .init { v, d in
            nonisolated(unsafe) let (v, d) = (v, d)
            let t = self.dataTask(with: r) { a, b, e in
                if let a, let b {
                    v((a, b))
                    d(.finished)
                } else {
                    d(.failure(e as? URLError ?? URLError(.unknown)))
                }
            }
            t.resume()
            return AnyCancellable { t.cancel() }
        }
    }
}
