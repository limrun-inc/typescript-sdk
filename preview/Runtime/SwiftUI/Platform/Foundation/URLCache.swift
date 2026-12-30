public final class CachedURLResponse: NSObject, @unchecked Sendable {
    public let response: URLResponse, data: Data, userInfo: [AnyHashable: Any]?, storagePolicy: URLCache.StoragePolicy
    public init(
        response: URLResponse, data: Data, userInfo: [AnyHashable: Any]? = nil,
        storagePolicy: URLCache.StoragePolicy = .allowed
    ) {
        self.response = response
        self.data = data
        self.userInfo = userInfo
        self.storagePolicy = storagePolicy
    }
}

/// Keeps what an app puts into it until a reload. The browser has its own cache for what sessions load.
open class URLCache: NSObject, @unchecked Sendable {
    public enum StoragePolicy: UInt, Sendable { case allowed, allowedInMemoryOnly, notAllowed }
    nonisolated(unsafe) public static var shared = URLCache(memoryCapacity: 4_000_000, diskCapacity: 20_000_000)
    public var memoryCapacity: Int, diskCapacity: Int
    private var kept: [URL: CachedURLResponse] = [:], order: [URL] = []
    public init(memoryCapacity: Int, diskCapacity: Int, diskPath: String? = nil) {
        self.memoryCapacity = memoryCapacity
        self.diskCapacity = diskCapacity
    }
    public init(memoryCapacity: Int, diskCapacity: Int, directory: URL?) {
        self.memoryCapacity = memoryCapacity
        self.diskCapacity = diskCapacity
    }
    public var currentMemoryUsage: Int { kept.values.reduce(0) { $0 + $1.data.count } }
    public var currentDiskUsage: Int { 0 }
    open func cachedResponse(for request: URLRequest) -> CachedURLResponse? { request.url.flatMap { kept[$0] } }
    open func storeCachedResponse(_ response: CachedURLResponse, for request: URLRequest) {
        guard let url = request.url, response.storagePolicy != .notAllowed else { return }
        removeCachedResponse(for: request)
        kept[url] = response
        order.append(url)
        while currentMemoryUsage > max(memoryCapacity, diskCapacity), !order.isEmpty {
            kept[order.removeFirst()] = nil
        }
    }
    open func removeCachedResponse(for request: URLRequest) {
        guard let url = request.url else { return }
        kept[url] = nil
        order.removeAll { $0 == url }
    }
    open func removeAllCachedResponses() { (kept, order) = ([:], []) }
}
