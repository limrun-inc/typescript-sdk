/// Makes the app's delegate and tells it that the app has started.
@MainActor @propertyWrapper public struct UIApplicationDelegateAdaptor<Delegate: NSObject & UIApplicationDelegate> {
    public let wrappedValue: Delegate
    /// Only Objective-C can make an object from its type alone, so the compiler adds `make`.
    public init(_ type: Delegate.Type, _make make: () -> Delegate) {
        let delegate = make()
        wrappedValue = delegate
        UIApplication.shared.delegate = delegate
        _later(0) { MainActor.assumeIsolated { launch(delegate, isNamedInPlist: false) } }
    }
}
