public enum WCSessionActivationState: Int, Sendable { case notActivated, inactive, activated }
public struct WCError: Error, Hashable, Sendable {
    public enum Code: Int, Sendable {
        case genericError = 7001, sessionNotSupported, sessionMissingDelegate, sessionNotActivated, deviceNotPaired,
            watchAppNotInstalled, notReachable
    }
    public let code: Code
    public init(_ code: Code) { self.code = code }
}
public final class WCSessionFile: NSObject, @unchecked Sendable {
    public let fileURL: URL, metadata: [String: Any]?
    init(_ url: URL, _ metadata: [String: Any]?) { (fileURL, self.metadata) = (url, metadata) }
}
public final class WCSessionFileTransfer: NSObject, @unchecked Sendable {
    public let file: WCSessionFile, isTransferring = false, progress = Progress()
    init(_ file: WCSessionFile) { self.file = file }
    public func cancel() {}
}
public final class WCSessionUserInfoTransfer: NSObject, @unchecked Sendable {
    public let userInfo: [String: Any], isTransferring = false
    init(_ info: [String: Any]) { userInfo = info }
    public func cancel() {}
}
/// Behaves as on an iPad, which cannot have a watch.
public final class WCSession: NSObject, @unchecked Sendable {
    public static let `default` = WCSession()
    public static func isSupported() -> Bool { false }
    public weak var delegate: (any WCSessionDelegate)?
    public let activationState = WCSessionActivationState.notActivated, isPaired = false, isWatchAppInstalled = false,
        isReachable = false, isComplicationEnabled = false, hasContentPending = false,
        remainingComplicationUserInfoTransfers = 0
    public let applicationContext: [String: Any] = [:], receivedApplicationContext: [String: Any] = [:]
    public func activate() {
        _later(0) { [self] in
            delegate?.session(self, activationDidCompleteWith: .notActivated, error: WCError(.sessionNotSupported))
        }
    }
    public func updateApplicationContext(_ context: [String: Any]) throws { throw WCError(.sessionNotSupported) }
    public func sendMessage(
        _ message: [String: Any], replyHandler: (([String: Any]) -> Void)?, errorHandler: ((any Error) -> Void)? = nil
    ) { _later(0) { errorHandler?(WCError(.sessionNotSupported)) } }
    public func sendMessageData(
        _ data: Data, replyHandler: ((Data) -> Void)?, errorHandler: ((any Error) -> Void)? = nil
    ) { _later(0) { errorHandler?(WCError(.sessionNotSupported)) } }
    @discardableResult public func transferUserInfo(_ info: [String: Any] = [:]) -> WCSessionUserInfoTransfer {
        WCSessionUserInfoTransfer(info)
    }
    @discardableResult public func transferCurrentComplicationUserInfo(_ info: [String: Any])
        -> WCSessionUserInfoTransfer
    { WCSessionUserInfoTransfer(info) }
    @discardableResult public func transferFile(_ file: URL, metadata: [String: Any]?) -> WCSessionFileTransfer {
        WCSessionFileTransfer(WCSessionFile(file, metadata))
    }
}
public protocol WCSessionDelegate: NSObjectProtocol {
    func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: (any Error)?)
    func sessionDidBecomeInactive(_ session: WCSession)
    func sessionDidDeactivate(_ session: WCSession)
    func sessionWatchStateDidChange(_ session: WCSession)
    func sessionReachabilityDidChange(_ session: WCSession)
    func session(_ session: WCSession, didReceiveMessage message: [String: Any])
    func session(
        _ session: WCSession, didReceiveMessage message: [String: Any],
        replyHandler: @escaping ([String: Any]) -> Void)
    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any])
    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any])
    func session(_ session: WCSession, didReceive file: WCSessionFile)
}
extension WCSessionDelegate {
    public func sessionWatchStateDidChange(_ session: WCSession) {}
    public func sessionReachabilityDidChange(_ session: WCSession) {}
    public func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {}
    public func session(
        _ session: WCSession, didReceiveMessage message: [String: Any],
        replyHandler: @escaping ([String: Any]) -> Void
    ) {}
    public func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {}
    public func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any]) {}
    public func session(_ session: WCSession, didReceive file: WCSessionFile) {}
}
