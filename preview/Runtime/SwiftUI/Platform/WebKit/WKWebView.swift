import Components

/// Shows a page in a frame of the browser, behind a hole in what the app draws. The frame has no
/// origin, so a page cannot reach the preview or its storage. The page's own files must allow other origins.
@MainActor open class WKWebView: UIView {
    public let configuration: WKWebViewConfiguration
    public weak var navigationDelegate: (any WKNavigationDelegate)?
    public weak var uiDelegate: (any WKUIDelegate)?
    /// The frame scrolls by itself, so this only keeps what it is told.
    public let scrollView = UIScrollView()
    public var allowsLinkPreview = true, isInspectable = false, allowsBackForwardNavigationGestures = false
    public var customUserAgent: String?
    public private(set) var url: URL?, isLoading = false
    public var estimatedProgress: Double { isLoading ? 0.5 : 1 }
    public var title: String? { nil }

    private static var last = 0
    private static var all: [Int: Weak] = [:]
    private struct Weak { weak var view: WKWebView? }
    private let page: Int
    private var task: WKURLSchemeTaskInPage?
    private var results: [Int: (Any?, (any Error)?) -> Void] = [:], asked = 0

    public init(frame: CGRect, configuration: WKWebViewConfiguration) {
        self.configuration = configuration
        Self.last += 1
        page = Self.last
        super.init(frame: frame)
        Self.all[page] = Weak(view: self)
    }
    public convenience override init(frame: CGRect) { self.init(frame: frame, configuration: WKWebViewConfiguration()) }
    public required init?(coder: NSCoder) { nil }
    deinit { Host.call("webClose", "\(page)") }

    @discardableResult open func load(_ request: URLRequest) -> WKNavigation? {
        guard let url = request.url else { return nil }
        stopLoading()
        begin(url)
        guard let handler = configuration.handlers[url.scheme ?? ""] else {
            Host.call("webOpen", "\(page)\u{1F}\(url.absoluteString)")
            return WKNavigation()
        }
        let task = WKURLSchemeTaskInPage(request) { [weak self] data, error in
            guard let self else { return }
            if let error {
                isLoading = false
                navigationDelegate?.webView(self, didFailProvisionalNavigation: WKNavigation(), withError: error)
            } else {
                show(String(decoding: data, as: UTF8.self))
            }
        }
        self.task = task
        handler.webView(self, start: task)
        return WKNavigation()
    }
    @discardableResult open func loadHTMLString(_ text: String, baseURL: URL?) -> WKNavigation? {
        stopLoading()
        begin(baseURL)
        show(text)
        return WKNavigation()
    }
    @discardableResult open func reload() -> WKNavigation? { url.flatMap { load(URLRequest(url: $0)) } }
    open func stopLoading() {
        guard let task, !task.isDone, let handler = configuration.handlers[url?.scheme ?? ""] else { return }
        self.task = nil
        handler.webView(self, stop: task)
    }
    private func begin(_ url: URL?) {
        (self.url, isLoading) = (url, true)
        navigationDelegate?.webView(self, didStartProvisionalNavigation: WKNavigation())
    }
    private func show(_ html: String) {
        let scripts = configuration.userContentController.userScripts
        func source(_ time: WKUserScriptInjectionTime) -> String {
            scripts.filter { $0.injectionTime == time }.map(\.source).joined(separator: "\n;\n")
        }
        let parts = ["\(page)", source(.atDocumentStart), source(.atDocumentEnd), html]
        Host.call("webShow", parts.joined(separator: "\u{1F}"))
    }

    open func evaluateJavaScript(
        _ script: String, completionHandler f: (@MainActor @Sendable (Any?, (any Error)?) -> Void)? = nil
    ) {
        asked += 1
        if let f { results[asked] = f }
        Host.call("webRun", "\(page)\u{1F}\(asked)\u{1F}\(script)")
    }

    /// The browser lets nobody take pictures of a page in a frame.
    open func takeSnapshot(
        with configuration: WKSnapshotConfiguration?,
        completionHandler f: @escaping @MainActor @Sendable (UIImage?, (any Error)?) -> Void
    ) { _later(0) { f(nil, CocoaError(.featureUnsupported)) } }
    open func takeSnapshot(configuration: WKSnapshotConfiguration?) async throws -> UIImage {
        throw CocoaError(.featureUnsupported)
    }

    /// Something that the page said. Called through `ui_web`.
    static func heard(_ page: Int, _ name: String, _ value: String) { all[page]?.view?.heard(name, value) }
    private func heard(_ name: String, _ value: String) {
        func json(_ text: String) -> Any? {
            let value = try? JSONSerialization.jsonObject(with: Data(text.utf8), options: .fragmentsAllowed)
            return value is NSNull ? nil : value
        }
        let split = value.firstIndex(of: "\u{1F}") ?? value.endIndex
        let (first, rest) = (String(value[..<split]), String(value[split...].dropFirst()))
        switch name {
        case "loaded":
            isLoading = false
            navigationDelegate?.webView(self, didFinish: WKNavigation())
        case "message":
            guard let handler = configuration.userContentController.handlers[first], let body = json(rest) else {
                return
            }
            let message = WKScriptMessage(name: first, body: body, frame: WKFrameInfo(url: url), view: self)
            handler.userContentController(configuration.userContentController, didReceive: message)
        case "result": results.removeValue(forKey: Int(first) ?? 0)?(json(rest), nil)
        case "failed": results.removeValue(forKey: Int(first) ?? 0)?(nil, WKError(message: rest))
        default: break
        }
    }

    private var ground: RGBA?
    /// Colors the frame, for pages that have no background of their own.
    func show(ground new: RGBA?) {
        guard new != ground else { return }
        ground = new
        let color = new.map { "rgb(\($0.r * 255) \($0.g * 255) \($0.b * 255) / \($0.a))" } ?? ""
        Host.call("webGround", "\(page)\u{1F}\(color)")
    }

    override var meaning: Semantics? {
        var s = Semantics(.web)
        s.value = "\(page)"
        s.label = accessibilityLabel
        s.identifier = accessibilityIdentifier
        return s
    }
}
public struct WKError: Error, LocalizedError {
    let message: String
    public var errorDescription: String? { message }
}

/// Something that a page in a `WKWebView` said.
@_cdecl("ui_web") @MainActor
public func ui_web(
    _ page: Int32, _ name: UnsafePointer<UInt8>?, _ nameLength: Int32, _ value: UnsafePointer<UInt8>?,
    _ valueLength: Int32
) {
    let (name, value) = (hostString(name, nameLength), hostString(value, valueLength))
    handle { WKWebView.heard(Int(page), name, value) }
}

/// Whether a page is the frontmost thing at a point, so that the browser gives the page the mouse.
@_cdecl("ui_page_at") @MainActor public func ui_page_at(_ x: Double, _ y: Double) -> Bool {
    Components.Window.shared.layer.hit(CGPoint(x: x, y: y))?.last?.properties.blend == .destinationOut
}
