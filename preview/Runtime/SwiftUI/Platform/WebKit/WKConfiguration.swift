@MainActor public final class WKWebViewConfiguration: NSObject {
    public var userContentController = WKUserContentController()
    public var websiteDataStore = WKWebsiteDataStore.default()
    public var mediaTypesRequiringUserActionForPlayback: WKAudiovisualMediaTypes = []
    public var allowsInlineMediaPlayback = false, suppressesIncrementalRendering = false
    private(set) var handlers: [String: any WKURLSchemeHandler] = [:]
    public override init() {}
    public func setURLSchemeHandler(_ handler: (any WKURLSchemeHandler)?, forURLScheme scheme: String) {
        handlers[scheme] = handler
    }
    public func urlSchemeHandler(forURLScheme scheme: String) -> (any WKURLSchemeHandler)? { handlers[scheme] }
}
public struct WKAudiovisualMediaTypes: OptionSet, Sendable {
    public let rawValue: UInt
    public init(rawValue: UInt) { self.rawValue = rawValue }
    public static let audio = Self(rawValue: 1), video = Self(rawValue: 2), all = Self(rawValue: .max)
}
@MainActor public final class WKSnapshotConfiguration: NSObject {
    public var rect = CGRect.null, snapshotWidth: NSNumber?, afterScreenUpdates = true
    public override init() {}
}
/// Pages here have no storage at all, so there is nothing to keep.
@MainActor public final class WKWebsiteDataStore: NSObject {
    private static let shared = WKWebsiteDataStore()
    public static func `default`() -> WKWebsiteDataStore { shared }
    public static func nonPersistent() -> WKWebsiteDataStore { WKWebsiteDataStore() }
    /// The browser decides about proxies, and apps cannot change that.
    public var proxyConfigurations: [ProxyConfiguration] = []
}
public enum WKUserScriptInjectionTime: Int, Sendable { case atDocumentStart, atDocumentEnd }
public final class WKUserScript: NSObject, @unchecked Sendable {
    public let source: String, injectionTime: WKUserScriptInjectionTime, isForMainFrameOnly: Bool
    public init(source: String, injectionTime: WKUserScriptInjectionTime, forMainFrameOnly: Bool) {
        (self.source, self.injectionTime, isForMainFrameOnly) = (source, injectionTime, forMainFrameOnly)
    }
}
@MainActor public final class WKUserContentController: NSObject {
    public private(set) var userScripts: [WKUserScript] = []
    private(set) var handlers: [String: any WKScriptMessageHandler] = [:]
    public override init() {}
    public func addUserScript(_ script: WKUserScript) { userScripts.append(script) }
    public func removeAllUserScripts() { userScripts = [] }
    public func add(_ handler: any WKScriptMessageHandler, name: String) { handlers[name] = handler }
    public func removeScriptMessageHandler(forName name: String) { handlers[name] = nil }
    public func removeAllScriptMessageHandlers() { handlers = [:] }
    public func add(_ rules: WKContentRuleList) { Host.warn("Rules that block parts of web pages have no effect") }
}
public final class WKContentRuleList: NSObject, @unchecked Sendable {
    public let identifier: String
    init(identifier: String) { self.identifier = identifier }
}
@MainActor public final class WKContentRuleListStore: NSObject {
    private static let shared = WKContentRuleListStore()
    public static func `default`() -> WKContentRuleListStore { shared }
    public func compileContentRuleList(forIdentifier name: String, encodedContentRuleList: String) async throws
        -> WKContentRuleList?
    { WKContentRuleList(identifier: name) }
}

@MainActor public protocol WKScriptMessageHandler: AnyObject {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage)
}
@MainActor public final class WKScriptMessage: NSObject {
    public let name: String, body: Any, frameInfo: WKFrameInfo
    public private(set) weak var webView: WKWebView?
    init(name: String, body: Any, frame: WKFrameInfo, view: WKWebView) {
        (self.name, self.body, frameInfo, webView) = (name, body, frame, view)
    }
}
@MainActor public final class WKSecurityOrigin: NSObject {
    public let `protocol`: String, host: String, port: Int
    init(_ url: URL?) { (`protocol`, host, port) = (url?.scheme ?? "", url?.host() ?? "", url?.port ?? 0) }
}
@MainActor public final class WKFrameInfo: NSObject {
    /// Only the page itself is heard, not the frames in it.
    public let isMainFrame = true, request: URLRequest, securityOrigin: WKSecurityOrigin
    init(url: URL?) {
        request = URLRequest(url: url ?? URL(string: "about:blank")!)
        securityOrigin = WKSecurityOrigin(url)
    }
}

@MainActor public protocol WKURLSchemeHandler: AnyObject {
    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask)
    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask)
}
@MainActor public protocol WKURLSchemeTask: AnyObject {
    var request: URLRequest { get }
    func didReceive(_ response: URLResponse)
    func didReceive(_ data: Data)
    func didFinish()
    func didFailWithError(_ error: any Error)
}
final class WKURLSchemeTaskInPage: WKURLSchemeTask {
    let request: URLRequest
    private var data = Data()
    private(set) var isDone = false
    private let done: (Data, (any Error)?) -> Void
    init(_ request: URLRequest, _ done: @escaping (Data, (any Error)?) -> Void) {
        (self.request, self.done) = (request, done)
    }
    func didReceive(_ response: URLResponse) {}
    func didReceive(_ data: Data) { self.data += data }
    func didFinish() { finish(nil) }
    func didFailWithError(_ error: any Error) { finish(error) }
    private func finish(_ error: (any Error)?) {
        guard !isDone else { return }
        isDone = true
        done(data, error)
    }
}
