// The browser follows links itself and does not ask first, so only the start and the end of loading are told.

public final class WKNavigation: NSObject {}
public enum WKNavigationActionPolicy: Int, Sendable { case cancel, allow, download }
public enum WKNavigationResponsePolicy: Int, Sendable { case cancel, allow, download }
public enum WKNavigationType: Int, Sendable {
    case linkActivated, formSubmitted, backForward, reload, formResubmitted
    case other = -1
}
@MainActor public final class WKNavigationAction: NSObject {
    public let request: URLRequest, sourceFrame: WKFrameInfo, targetFrame: WKFrameInfo?
    public let navigationType = WKNavigationType.other, shouldPerformDownload = false
    init(url: URL) { (request, sourceFrame, targetFrame) = (URLRequest(url: url), .init(url: url), .init(url: url)) }
}
@MainActor public final class WKNavigationResponse: NSObject {
    public let response: URLResponse, isForMainFrame = true, canShowMIMEType = true
    init(_ response: URLResponse) { self.response = response }
}
@MainActor public protocol WKNavigationDelegate: AnyObject {
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!)
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!)
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: any Error)
    func webView(
        _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: any Error)
}
extension WKNavigationDelegate {
    public func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {}
    public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {}
    public func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: any Error) {}
    public func webView(
        _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: any Error
    ) {}
}
@MainActor public protocol WKUIDelegate: AnyObject {}
public final class WKOpenPanelParameters: NSObject { public let allowsMultipleSelection = false }
public final class WKContextMenuElementInfo: NSObject { public let linkURL: URL? = nil }
public enum WKMediaCaptureType: Int, Sendable { case camera, microphone, cameraAndMicrophone }
public enum WKPermissionDecision: Int, Sendable { case prompt, grant, deny }
