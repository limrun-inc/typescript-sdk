/// Nobody can tell a page whether a keyboard is attached.
public final class GCKeyboard: NSObject, @unchecked Sendable {
    public static var coalesced: GCKeyboard? { nil }
}
extension NSNotification.Name {
    public static let GCKeyboardDidConnect = Self("GCKeyboardDidConnect"),
        GCKeyboardDidDisconnect = Self("GCKeyboardDidDisconnect")
}
