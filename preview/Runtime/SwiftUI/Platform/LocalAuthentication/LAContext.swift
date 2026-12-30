public enum LAPolicy: Int, Sendable { case deviceOwnerAuthenticationWithBiometrics = 1, deviceOwnerAuthentication = 2 }
public enum LABiometryType: Int, Sendable { case none = 0, touchID = 1, faceID = 2, opticID = 4 }
public struct LAError: Error, Hashable, Sendable {
    public enum Code: Int, Sendable {
        case authenticationFailed = -1, userCancel = -2, userFallback = -3, systemCancel = -4, passcodeNotSet = -5,
            biometryNotAvailable = -6, biometryNotEnrolled = -7, biometryLockout = -8, appCancel = -9,
            invalidContext = -10, notInteractive = -1004
    }
    public let code: Code
    public init(_ code: Code) { self.code = code }
    public static let authenticationFailed = Code.authenticationFailed, userCancel = Code.userCancel,
        passcodeNotSet = Code.passcodeNotSet, biometryNotAvailable = Code.biometryNotAvailable
}
extension LAError.Code {
    public static func ~= (code: Self, error: any Error) -> Bool { (error as? LAError)?.code == code }
}
/// Behaves as on a device without a passcode, because a page cannot tell who holds it.
public final class LAContext: NSObject, @unchecked Sendable {
    public var localizedFallbackTitle: String?, localizedCancelTitle: String?
    public var biometryType: LABiometryType { .none }
    public func canEvaluatePolicy(_ policy: LAPolicy, error: UnsafeMutablePointer<NSError?>?) -> Bool { false }
    public func evaluatePolicy(_ policy: LAPolicy, localizedReason: String) async throws -> Bool {
        throw LAError(.passcodeNotSet)
    }
    public func evaluatePolicy(
        _ policy: LAPolicy, localizedReason: String, reply: @escaping @Sendable (Bool, (any Error)?) -> Void
    ) { _later(0) { reply(false, LAError(.passcodeNotSet)) } }
    public func invalidate() {}
}
