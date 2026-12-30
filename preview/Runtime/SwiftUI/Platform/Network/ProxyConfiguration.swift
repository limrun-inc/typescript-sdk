public enum NWEndpoint: Hashable, Sendable {
    public struct Port: RawRepresentable, Hashable, Sendable, ExpressibleByIntegerLiteral {
        public let rawValue: UInt16
        public init?(rawValue: UInt16) { self.rawValue = rawValue }
        public init(integerLiteral value: UInt16) { rawValue = value }
    }
    public enum Host: Hashable, Sendable, ExpressibleByStringLiteral {
        case name(String)
        public init(_ name: String) { self = .name(name) }
        public init(stringLiteral name: String) { self = .name(name) }
    }
    case hostPort(host: Host, port: Port)
}
/// Remembers what it is told. The browser decides about proxies.
public struct ProxyConfiguration: Sendable {
    public var allowFailover = false
    public init(httpCONNECTProxy endpoint: NWEndpoint) {}
    public init(socksv5Proxy endpoint: NWEndpoint) {}
}
