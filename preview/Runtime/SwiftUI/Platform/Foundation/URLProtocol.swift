public protocol URLProtocolClient: NSObjectProtocol {
    func urlProtocol(_ p: URLProtocol, didReceive response: URLResponse, cacheStoragePolicy: URLCache.StoragePolicy)
    func urlProtocol(_ p: URLProtocol, didLoad data: Data)
    func urlProtocolDidFinishLoading(_ p: URLProtocol)
    func urlProtocol(_ p: URLProtocol, didFailWithError error: any Error)
    func urlProtocol(_ p: URLProtocol, wasRedirectedTo request: URLRequest, redirectResponse: URLResponse)
    func urlProtocol(_ p: URLProtocol, cachedResponseIsValid cached: CachedURLResponse)
}

/// Answers requests in place of the network, as apps do with sample data.
open class URLProtocol: NSObject, @unchecked Sendable {
    private nonisolated(unsafe) static var registered: [URLProtocol.Type] = []

    public let request: URLRequest, cachedResponse: CachedURLResponse?, client: (any URLProtocolClient)?
    public private(set) var task: URLSessionTask?
    public required init(request: URLRequest, cachedResponse: CachedURLResponse?, client: (any URLProtocolClient)?) {
        (self.request, self.cachedResponse, self.client) = (request, cachedResponse, client)
    }
    public convenience init(task: URLSessionTask, cachedResponse: CachedURLResponse?, client: (any URLProtocolClient)?)
    {
        self.init(request: task.currentRequest!, cachedResponse: cachedResponse, client: client)
        self.task = task
    }
    open class func canInit(with request: URLRequest) -> Bool { false }
    open class func canInit(with task: URLSessionTask) -> Bool {
        task.currentRequest.map { canInit(with: $0) } ?? false
    }
    open class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    open class func requestIsCacheEquivalent(_ a: URLRequest, to b: URLRequest) -> Bool { a == b }
    open func startLoading() {}
    open func stopLoading() {}

    /// The newest one is asked first.
    @discardableResult public class func registerClass(_ one: AnyClass) -> Bool {
        guard let one = one as? URLProtocol.Type else { return false }
        registered.insert(one, at: 0)
        return true
    }
    public class func unregisterClass(_ one: AnyClass) { registered.removeAll { $0 == one } }

    /// The answer of the first protocol that wants a request, or nil when it is for the network.
    static func answer(_ request: URLRequest, _ own: [AnyClass]?) async throws -> (Data, HTTPURLResponse)? {
        let all = (own ?? []).compactMap { $0 as? URLProtocol.Type } + registered
        guard let one = all.first(where: { $0.canInit(with: request) }) else { return nil }
        let answer = Answer()
        let loading = one.init(request: one.canonicalRequest(for: request), cachedResponse: nil, client: answer)
        defer { loading.stopLoading() }
        return try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation {
                answer.wait = $0
                loading.startLoading()
            }
        } onCancel: {
            answer.end(.failure(URLError(.cancelled)))
        }
    }

    private final class Answer: NSObject, URLProtocolClient, @unchecked Sendable {
        var wait: CheckedContinuation<(Data, HTTPURLResponse), any Error>?
        private var data = Data(), response: URLResponse?

        func end(_ result: Result<(Data, HTTPURLResponse), any Error>) {
            wait?.resume(with: result)
            wait = nil
        }
        func urlProtocol(
            _ p: URLProtocol, didReceive response: URLResponse, cacheStoragePolicy: URLCache.StoragePolicy
        ) { self.response = response }
        func urlProtocol(_ p: URLProtocol, didLoad data: Data) { self.data += data }
        func urlProtocolDidFinishLoading(_ p: URLProtocol) {
            let response =
                response as? HTTPURLResponse
                ?? (self.response?.url ?? p.request.url).flatMap {
                    HTTPURLResponse(url: $0, statusCode: 200, httpVersion: nil, headerFields: nil)
                }
            end(response.map { .success((data, $0)) } ?? .failure(URLError(.badServerResponse)))
        }
        func urlProtocol(_ p: URLProtocol, didFailWithError error: any Error) { end(.failure(error)) }
        func urlProtocol(_ p: URLProtocol, wasRedirectedTo request: URLRequest, redirectResponse: URLResponse) {}
        func urlProtocol(_ p: URLProtocol, cachedResponseIsValid cached: CachedURLResponse) {
            (response, data) = (cached.response, cached.data)
            urlProtocolDidFinishLoading(p)
        }
    }
}
