public final class NotificationCenter: @unchecked Sendable {
    public static let `default` = NotificationCenter()
    var obs: [ObjectIdentifier: (NSObject, Notification.Name?, AnyObject?, (Notification) -> Void)] = [:],
        order: [ObjectIdentifier] = []
    public init() {}
    public func addObserver(
        _ observer: Any, selector: Selector, name: Notification.Name?, object: Any?
    ) {
        let target = observer as AnyObject
        let token = addObserver(forName: name, object: object, queue: nil) { [weak target] note in
            nonisolated(unsafe) let note = note
            MainActor.assumeIsolated { selector.perform(on: target, note) }
        }
        listeners[ObjectIdentifier(target), default: []].append((name, token))
    }
    @discardableResult public func addObserver(
        forName n: Notification.Name?, object: Any?, queue: OperationQueue?, using f: @escaping (Notification) -> Void
    ) -> any NSObjectProtocol {
        let t = NSObject()
        obs[ObjectIdentifier(t)] = (t, n, object.map { $0 as AnyObject }, f)
        order.append(ObjectIdentifier(t))
        return t
    }
    /// What was added with a selector goes by the object that listens.
    private var listeners: [ObjectIdentifier: [(name: Notification.Name?, token: any NSObjectProtocol)]] = [:]
    public func removeObserver(_ o: Any, name: Notification.Name?, object: Any?) {
        let id = ObjectIdentifier(o as AnyObject)
        for one in listeners[id] ?? [] where name == nil || one.name == name { removeObserver(one.token) }
        listeners[id]?.removeAll { name == nil || $0.name == name }
    }
    public func removeObserver(_ o: Any) {
        for one in listeners.removeValue(forKey: ObjectIdentifier(o as AnyObject)) ?? [] { removeObserver(one.token) }
        let i = ObjectIdentifier(o as AnyObject)
        obs[i] = nil
        order.removeAll { $0 == i }
    }
    public func post(_ n: Notification) {
        for i in order {
            if let o = obs[i], o.1 == nil || o.1 == n.name, o.2 == nil || o.2 === n.object.map({ $0 as AnyObject }) {
                o.3(n)
            }
        }
    }
    public func post(name: Notification.Name, object: Any?, userInfo: [AnyHashable: Any]? = nil) {
        post(Notification(name: name, object: object, userInfo: userInfo))
    }
    public func notifications(named n: Notification.Name, object: AnyObject? = nil) -> AsyncStream<Notification> {
        AsyncStream { k in
            nonisolated(unsafe) let t = self.addObserver(forName: n, object: object, queue: nil) {
                nonisolated(unsafe) let x = $0
                k.yield(x)
            }
            k.onTermination = { _ in self.removeObserver(t) }
        }
    }
}
