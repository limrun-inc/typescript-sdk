@MainActor public struct DismissSearchAction {
    let nav: NavInfo?
    public func callAsFunction() { nav?.endSearch() }
}

public struct RequestReviewAction { @MainActor public func callAsFunction() {} }

public struct DismissAction {
    let f: () -> Void
    var presented = false
    public func callAsFunction() { f() }
}

public struct PresentationMode {
    public let isPresented: Bool
    let d: DismissAction
    public mutating func dismiss() { d() }
}

public struct RefreshAction {
    let f: () async -> Void
    public func callAsFunction() async { await f() }
}

public struct OpenURLAction {
    public struct Result {
        let k: Int
        public static let handled = Result(k: 0), discarded = Result(k: 1), systemAction = Result(k: 2)
        public static func systemAction(_ u: URL) -> Result { Result(k: 2) }
    }
    var h: ((URL) -> Result)?
    public init(handler: @escaping (URL) -> Result) { h = handler }
    init() {}
    public func callAsFunction(_ u: URL) {
        if let h, h(u).k != 2 { return }
        Host.call("open", u.absoluteString)
    }
    public func callAsFunction(_ u: URL, completion: @escaping (Bool) -> Void) {
        self(u)
        completion(true)
    }
}
