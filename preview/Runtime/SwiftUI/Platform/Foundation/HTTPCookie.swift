public final class HTTPCookie: NSObject, @unchecked Sendable {
    public enum AcceptPolicy: UInt, Sendable { case always, never, onlyFromMainDocumentDomain }
    public let properties: [HTTPCookiePropertyKey: Any]?
    public let name: String, value: String, domain: String, path: String, expiresDate: Date?, isSecure: Bool

    public init?(properties: [HTTPCookiePropertyKey: Any]) {
        func text(_ key: HTTPCookiePropertyKey) -> String? { properties[key].map { "\($0)" } }
        let origin = (properties[.originURL] as? URL)?.host ?? text(.originURL).flatMap(URL.init(string:))?.host
        guard let name = text(.name), let value = text(.value), let domain = text(.domain) ?? origin else { return nil }
        (self.properties, self.name, self.value, self.domain) = (properties, name, value, domain.lowercased())
        path = text(.path) ?? "/"
        let age = text(.maximumAge).flatMap(Double.init).map { Date(timeIntervalSinceNow: $0) }
        expiresDate = age ?? properties[.expires] as? Date
        isSecure = text(.secure).map { !["", "false", "0"].contains($0.lowercased()) } ?? false
    }
    public var isSessionOnly: Bool { expiresDate == nil }
    public var isHTTPOnly: Bool { false }
    public class func requestHeaderFields(with cookies: [HTTPCookie]) -> [String: String] {
        cookies.isEmpty ? [:] : ["Cookie": cookies.map { "\($0.name)=\($0.value)" }.joined(separator: "; ")]
    }
    fileprivate func belongs(to url: URL) -> Bool {
        guard let host = url.host?.lowercased(), expiresDate ?? .distantFuture > Date() else { return false }
        let isInside = domain.hasPrefix(".") && (host.hasSuffix(domain) || host == domain.dropFirst())
        return (host == domain || isInside) && (!isSecure || url.scheme == "https")
            && (url.path.isEmpty ? "/" : url.path).hasPrefix(path)
    }
}
public struct HTTPCookiePropertyKey: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public init(_ rawValue: String) { self.rawValue = rawValue }
    public static let name = Self("Name"), value = Self("Value"), domain = Self("Domain"), path = Self("Path"),
        expires = Self("Expires"), maximumAge = Self("Max-Age"), originURL = Self("OriginURL"), secure = Self("Secure"),
        version = Self("Version"), comment = Self("Comment"), commentURL = Self("CommentURL"),
        discard = Self("Discard"), port = Self("Port"), sameSitePolicy = Self("SameSite")
}

/// The cookies that the app itself puts here. The browser adds its own to requests and shows none of them.
public final class HTTPCookieStorage: NSObject, @unchecked Sendable {
    public static let shared = HTTPCookieStorage()
    public static func sharedCookieStorage(forGroupContainerIdentifier id: String) -> HTTPCookieStorage { shared }
    public private(set) var cookies: [HTTPCookie]? = []
    public var cookieAcceptPolicy = HTTPCookie.AcceptPolicy.always
    public func cookies(for url: URL) -> [HTTPCookie]? { cookies?.filter { $0.belongs(to: url) } }
    public func setCookie(_ cookie: HTTPCookie) {
        deleteCookie(cookie)
        cookies?.append(cookie)
    }
    public func setCookies(_ added: [HTTPCookie], for url: URL?, mainDocumentURL: URL?) { added.forEach(setCookie) }
    public func deleteCookie(_ cookie: HTTPCookie) {
        cookies?.removeAll { $0.name == cookie.name && $0.domain == cookie.domain && $0.path == cookie.path }
    }
    public func removeCookies(since date: Date) { cookies = [] }
}
