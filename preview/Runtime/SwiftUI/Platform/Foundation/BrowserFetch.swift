import CHost

/// Requests that the page makes for the app.
enum BrowserFetch {
    nonisolated(unsafe) static var waiting: [Int32: CheckedContinuation<(Int, String, Data), any Error>] = [:],
        next: Int32 = 0
    static func fetch(_ kind: String, _ url: String, _ headers: [String: String] = [:], _ body: Data = Data())
        async throws -> (Int, String, Data)
    {
        try await withCheckedThrowingContinuation { k in
            next += 1
            waiting[next] = k
            let id = next
            let req = ([kind, url] + headers.map { "\($0): \($1)" }).joined(separator: "\n")
            Host.withUTF8(req) { p, n in
                body.withUnsafeBytes {
                    host_fetch(id, p, n, $0.baseAddress?.assumingMemoryBound(to: UInt8.self), Int32(body.count))
                }
            }
        }
    }
    static func imageSize(_ u: String) async throws -> CGSize {
        let r = try await fetch("IMAGE", u)
        let p = r.1.split(separator: "x").compactMap { Double($0) }
        guard p.count == 2 else { throw URLError(.cannotDecodeContentData) }
        return CGSize(width: p[0], height: p[1])
    }
}

@_cdecl("ui_fetched") @MainActor public func ui_fetched(
    _ id: Int32, _ status: Int32, _ h: UnsafePointer<UInt8>?, _ hl: Int32, _ b: UnsafePointer<UInt8>?, _ bl: Int32
) {
    guard let k = BrowserFetch.waiting.removeValue(forKey: id) else { return }
    if status < 0 {
        k.resume(throwing: URLError.told(.cannotConnectToHost, "Could not connect to the server.", nil))
    } else {
        k.resume(returning: (Int(status), hostString(h, hl), b.map { Data(bytes: $0, count: Int(bl)) } ?? Data()))
    }
    pump()
}
