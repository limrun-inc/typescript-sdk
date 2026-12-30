public struct NWPath: Equatable, Sendable {
    public enum Status: Sendable { case satisfied, unsatisfied, requiresConnection }
    public let status: Status
    public let isExpensive = false, isConstrained = false
    /// The browser does not say what the network is made of.
    public let availableInterfaces: [NWInterface] = []
    public func usesInterfaceType(_ type: NWInterface.InterfaceType) -> Bool { false }
}
/// Says that there is a network, because the page came from one.
public final class NWPathMonitor: @unchecked Sendable {
    public var pathUpdateHandler: (@Sendable (NWPath) -> Void)?
    public let currentPath = NWPath(status: .satisfied)
    public private(set) var queue: DispatchQueue?
    public init() {}
    public func start(queue: DispatchQueue) {
        self.queue = queue
        queue.async { [weak self] in
            guard let self else { return }
            pathUpdateHandler?(currentPath)
        }
    }
    public func cancel() { pathUpdateHandler = nil }
}
public struct NWInterface: Hashable, Sendable {
    public enum InterfaceType: Sendable { case other, wifi, cellular, wiredEthernet, loopback }
    public let name: String, type: InterfaceType
}
