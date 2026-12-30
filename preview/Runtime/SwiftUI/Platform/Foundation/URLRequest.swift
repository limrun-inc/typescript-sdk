// Foundation has requests and sessions only in a module of its own on WebAssembly, and that one needs a network the page
// does not have. These go through the browser.

public struct URLRequest: Hashable, Sendable {
    public enum CachePolicy: UInt, Sendable {
        case useProtocolCachePolicy = 0, reloadIgnoringLocalCacheData = 1, returnCacheDataElseLoad = 2,
            returnCacheDataDontLoad = 3, reloadIgnoringLocalAndRemoteCacheData = 4, reloadRevalidatingCacheData = 5
        public static let reloadIgnoringCacheData = Self.reloadIgnoringLocalCacheData
    }
    public enum NetworkServiceType: UInt, Sendable { case `default` = 0, video = 2, background = 3, responsiveData = 6 }
    public var url: URL?, httpMethod: String? = "GET", httpBody: Data?, allHTTPHeaderFields: [String: String]? = [:]
    nonisolated(unsafe) public var httpBodyStream: InputStream?
    public var cachePolicy: CachePolicy, timeoutInterval: TimeInterval, mainDocumentURL: URL?
    // The browser decides about these.
    public var httpShouldHandleCookies = true, httpShouldUsePipelining = false, allowsCellularAccess = true,
        allowsExpensiveNetworkAccess = true, allowsConstrainedNetworkAccess = true, assumesHTTP3Capable = false,
        networkServiceType = NetworkServiceType.default
    public init(url: URL, cachePolicy: CachePolicy = .useProtocolCachePolicy, timeoutInterval: TimeInterval = 60) {
        self.url = url
        self.cachePolicy = cachePolicy
        self.timeoutInterval = timeoutInterval
    }
    private func name(_ field: String) -> String {
        allHTTPHeaderFields?.keys.first { $0.lowercased() == field.lowercased() } ?? field
    }
    public mutating func setValue(_ v: String?, forHTTPHeaderField f: String) {
        var fields = allHTTPHeaderFields ?? [:]
        fields[name(f)] = v
        allHTTPHeaderFields = fields
    }
    public mutating func addValue(_ v: String, forHTTPHeaderField f: String) {
        setValue(value(forHTTPHeaderField: f).map { $0 + "," + v } ?? v, forHTTPHeaderField: f)
    }
    public func value(forHTTPHeaderField f: String) -> String? { allHTTPHeaderFields?[name(f)] }
}

open class URLResponse: NSObject, @unchecked Sendable {
    public let url: URL?, mimeType: String?, expectedContentLength: Int64, textEncodingName: String?
    public init(url: URL, mimeType: String?, expectedContentLength: Int, textEncodingName: String?) {
        self.url = url
        self.mimeType = mimeType
        self.expectedContentLength = Int64(expectedContentLength)
        self.textEncodingName = textEncodingName
    }
    public var suggestedFilename: String? { url?.lastPathComponent }
}

public final class HTTPURLResponse: URLResponse, @unchecked Sendable {
    public let statusCode: Int, allHeaderFields: [AnyHashable: Any]
    public init?(url: URL, statusCode: Int, httpVersion: String?, headerFields: [String: String]?) {
        self.statusCode = statusCode
        let fields = headerFields ?? [:]
        allHeaderFields = fields
        func field(_ name: String) -> String? { fields.first { $0.key.lowercased() == name }?.value }
        let type = field("content-type")?.split(separator: ";").map { $0.trimmingCharacters(in: .whitespaces) } ?? []
        super.init(
            url: url, mimeType: type.first?.lowercased(),
            // The length is of what was sent, which is less than what arrives if it was packed.
            expectedContentLength: field("content-encoding") == nil
                ? field("content-length").flatMap { Int($0) } ?? -1 : -1,
            textEncodingName: type.first { $0.lowercased().hasPrefix("charset=") }.map { String($0.dropFirst(8)) })
    }
    public func value(forHTTPHeaderField f: String) -> String? {
        allHeaderFields.first { ($0.key as? String)?.lowercased() == f.lowercased() }?.value as? String
    }
    public static func localizedString(forStatusCode code: Int) -> String {
        [
            200: "no error", 201: "created", 204: "no content", 301: "moved permanently", 304: "not modified",
            400: "bad request", 401: "unauthorized", 403: "forbidden", 404: "not found",
            500: "internal server error", 503: "service unavailable",
        ][code] ?? (code < 500 ? "client error" : "server error")
    }
}

public struct URLError: Error, Hashable, @unchecked Sendable, LocalizedError {
    public struct Code: Hashable, Sendable, RawRepresentable {
        public let rawValue: Int
        public init(rawValue: Int) { self.rawValue = rawValue }
        private init(_ n: Int) { rawValue = n }
        public static let unknown = Self(-1), cancelled = Self(-999), badURL = Self(-1000), timedOut = Self(-1001),
            unsupportedURL = Self(-1002), cannotFindHost = Self(-1003), cannotConnectToHost = Self(-1004),
            networkConnectionLost = Self(-1005), dnsLookupFailed = Self(-1006), httpTooManyRedirects = Self(-1007),
            resourceUnavailable = Self(-1008), notConnectedToInternet = Self(-1009),
            redirectToNonExistentLocation = Self(-1010), badServerResponse = Self(-1011),
            userCancelledAuthentication = Self(-1012), userAuthenticationRequired = Self(-1013),
            zeroByteResource = Self(-1014), cannotDecodeRawData = Self(-1015), cannotDecodeContentData = Self(-1016),
            cannotParseResponse = Self(-1017), internationalRoamingOff = Self(-1018), callIsActive = Self(-1019),
            dataNotAllowed = Self(-1020), requestBodyStreamExhausted = Self(-1021),
            appTransportSecurityRequiresSecureConnection = Self(-1022), fileDoesNotExist = Self(-1100),
            fileIsDirectory = Self(-1101), noPermissionsToReadFile = Self(-1102),
            dataLengthExceedsMaximum = Self(-1103), secureConnectionFailed = Self(-1200),
            serverCertificateHasBadDate = Self(-1201), serverCertificateUntrusted = Self(-1202),
            serverCertificateHasUnknownRoot = Self(-1203), serverCertificateNotYetValid = Self(-1204),
            clientCertificateRejected = Self(-1205), clientCertificateRequired = Self(-1206),
            cannotLoadFromNetwork = Self(-2000), cannotCreateFile = Self(-3000), cannotOpenFile = Self(-3001),
            cannotCloseFile = Self(-3002), cannotWriteToFile = Self(-3003), cannotRemoveFile = Self(-3004),
            cannotMoveFile = Self(-3005), downloadDecodingFailedMidStream = Self(-3006),
            downloadDecodingFailedToComplete = Self(-3007), backgroundSessionRequiresSharedContainer = Self(-995),
            backgroundSessionInUseByAnotherProcess = Self(-996), backgroundSessionWasDisconnected = Self(-997)
    }
    public enum NetworkUnavailableReason: Int, Sendable { case cellular, expensive, constrained }
    public static let unknown = Code.unknown, cancelled = Code.cancelled, badURL = Code.badURL,
        timedOut = Code.timedOut, unsupportedURL = Code.unsupportedURL, cannotFindHost = Code.cannotFindHost,
        cannotConnectToHost = Code.cannotConnectToHost, networkConnectionLost = Code.networkConnectionLost,
        dnsLookupFailed = Code.dnsLookupFailed, httpTooManyRedirects = Code.httpTooManyRedirects,
        resourceUnavailable = Code.resourceUnavailable, notConnectedToInternet = Code.notConnectedToInternet,
        redirectToNonExistentLocation = Code.redirectToNonExistentLocation, badServerResponse = Code.badServerResponse,
        userCancelledAuthentication = Code.userCancelledAuthentication,
        userAuthenticationRequired = Code.userAuthenticationRequired, zeroByteResource = Code.zeroByteResource,
        cannotDecodeRawData = Code.cannotDecodeRawData, cannotDecodeContentData = Code.cannotDecodeContentData,
        cannotParseResponse = Code.cannotParseResponse, internationalRoamingOff = Code.internationalRoamingOff,
        callIsActive = Code.callIsActive, dataNotAllowed = Code.dataNotAllowed,
        requestBodyStreamExhausted = Code.requestBodyStreamExhausted,
        appTransportSecurityRequiresSecureConnection = Code.appTransportSecurityRequiresSecureConnection,
        fileDoesNotExist = Code.fileDoesNotExist, fileIsDirectory = Code.fileIsDirectory,
        noPermissionsToReadFile = Code.noPermissionsToReadFile,
        dataLengthExceedsMaximum = Code.dataLengthExceedsMaximum, secureConnectionFailed = Code.secureConnectionFailed,
        serverCertificateHasBadDate = Code.serverCertificateHasBadDate,
        serverCertificateUntrusted = Code.serverCertificateUntrusted,
        serverCertificateHasUnknownRoot = Code.serverCertificateHasUnknownRoot,
        serverCertificateNotYetValid = Code.serverCertificateNotYetValid,
        clientCertificateRejected = Code.clientCertificateRejected,
        clientCertificateRequired = Code.clientCertificateRequired, cannotLoadFromNetwork = Code.cannotLoadFromNetwork,
        cannotCreateFile = Code.cannotCreateFile, cannotOpenFile = Code.cannotOpenFile,
        cannotCloseFile = Code.cannotCloseFile, cannotWriteToFile = Code.cannotWriteToFile,
        cannotRemoveFile = Code.cannotRemoveFile, cannotMoveFile = Code.cannotMoveFile,
        downloadDecodingFailedMidStream = Code.downloadDecodingFailedMidStream,
        downloadDecodingFailedToComplete = Code.downloadDecodingFailedToComplete,
        backgroundSessionRequiresSharedContainer = Code.backgroundSessionRequiresSharedContainer,
        backgroundSessionInUseByAnotherProcess = Code.backgroundSessionInUseByAnotherProcess,
        backgroundSessionWasDisconnected = Code.backgroundSessionWasDisconnected
    public let code: Code, userInfo: [String: Any]
    public init(_ c: Code, userInfo: [String: Any] = [:]) { (code, self.userInfo) = (c, userInfo) }
    /// As a session of iOS says it.
    static func told(_ code: Code, _ text: String, _ url: URL?) -> URLError {
        var info: [String: Any] = [NSLocalizedDescriptionKey: text]
        info[NSURLErrorFailingURLErrorKey] = url
        info[NSURLErrorFailingURLStringErrorKey] = url?.absoluteString
        return URLError(code, userInfo: info)
    }
    public static func == (a: URLError, b: URLError) -> Bool { a.code == b.code }
    public func hash(into hasher: inout Hasher) { hasher.combine(code) }
    public var failingURL: URL? { userInfo[NSURLErrorFailingURLErrorKey] as? URL }
    public var failureURLString: String? { userInfo[NSURLErrorFailingURLStringErrorKey] as? String }
    public var networkUnavailableReason: NetworkUnavailableReason? { nil }
    public var downloadTaskResumeData: Data? { nil }
    public var errorCode: Int { code.rawValue }
    public var errorUserInfo: [String: Any] { userInfo }
    public var errorDescription: String? {
        userInfo[NSLocalizedDescriptionKey] as? String
            ?? "The operation couldn’t be completed. (NSURLErrorDomain error \(code.rawValue).)"
    }
}
public let NSURLErrorFailingURLStringErrorKey = "NSErrorFailingURLStringKey"
public let NSURLSessionDownloadTaskResumeData = "NSURLSessionDownloadTaskResumeData"
public let NSURLSessionTransferSizeUnknown: Int64 = -1
public let NSURLErrorFailingURLErrorKey = "NSErrorFailingURLKey"
/// Lets `catch URLError.cancelled` find an error by its code.
public func ~= (code: URLError.Code, error: any Error) -> Bool {
    let error = error as NSError
    return error.domain == NSURLErrorDomain && error.code == code.rawValue
}
public let NSURLErrorDomain = "NSURLErrorDomain"
public let NSURLErrorCancelled = -999
public let NSURLErrorTimedOut = -1001
public let NSURLErrorNotConnectedToInternet = -1009
extension URLError: CustomNSError { public static var errorDomain: String { NSURLErrorDomain } }

extension Stream {
    /// Pages load answers in one piece, so there is nothing to pass from one stream to another.
    public class func getBoundStreams(
        withBufferSize size: Int, inputStream: UnsafeMutablePointer<InputStream?>?,
        outputStream: UnsafeMutablePointer<OutputStream?>?
    ) { Host.warn("Streams that are bound to each other are not supported yet") }
}
