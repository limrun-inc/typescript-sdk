/// What signing in with Apple gives. Nothing here ever makes one: a preview has nobody's Apple account.
public final class ASAuthorization: NSObject, Sendable {
    public struct Scope: Hashable, RawRepresentable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public static let fullName = Scope(rawValue: "full_name"), email = Scope(rawValue: "email")
    }
    public let provider: any ASAuthorizationProvider, credential: any ASAuthorizationCredential
    init(provider: any ASAuthorizationProvider, credential: any ASAuthorizationCredential) {
        self.provider = provider
        self.credential = credential
    }
}
public protocol ASAuthorizationProvider: NSObjectProtocol, Sendable {}
public protocol ASAuthorizationCredential: NSObjectProtocol, Sendable {}

public final class ASAuthorizationAppleIDCredential: NSObject, ASAuthorizationCredential, Sendable {
    public let user: String, state: String?, email: String?, fullName: PersonNameComponents?
    public let identityToken: Data?, authorizationCode: Data?, authorizedScopes: [ASAuthorization.Scope]
    private override init() {
        (user, state, email, fullName) = ("", nil, nil, nil)
        (identityToken, authorizationCode, authorizedScopes) = (nil, nil, [])
    }
}

public final class ASAuthorizationAppleIDProvider: NSObject, ASAuthorizationProvider, Sendable {
    public enum CredentialState: Int, Sendable { case revoked, authorized, notFound, transferred }
    public func createRequest() -> ASAuthorizationAppleIDRequest { ASAuthorizationAppleIDRequest(provider: self) }
    public func getCredentialState(
        forUserID user: String, completion: @escaping @Sendable (CredentialState, (any Error)?) -> Void
    ) { _later(0) { completion(.notFound, nil) } }
    public func credentialState(forUserID user: String) async throws -> CredentialState { .notFound }
}

open class ASAuthorizationRequest: NSObject {
    public let provider: any ASAuthorizationProvider
    init(provider: any ASAuthorizationProvider) { self.provider = provider }
}
open class ASAuthorizationOpenIDRequest: ASAuthorizationRequest {
    open var requestedScopes: [ASAuthorization.Scope]?, state: String?, nonce: String?
}
open class ASAuthorizationAppleIDRequest: ASAuthorizationOpenIDRequest { open var user: String? }

public struct ASAuthorizationError: Error, Hashable, Sendable {
    public enum Code: Int, Sendable {
        case unknown = 1000, canceled, invalidResponse, notHandled, failed, notInteractive
    }
    public let code: Code
    public init(_ code: Code) { self.code = code }
    public static let unknown = Code.unknown, canceled = Code.canceled, invalidResponse = Code.invalidResponse,
        notHandled = Code.notHandled, failed = Code.failed, notInteractive = Code.notInteractive
}
extension ASAuthorizationError.Code {
    public static func ~= (code: Self, error: any Error) -> Bool { (error as? ASAuthorizationError)?.code == code }
}

public typealias ASPresentationAnchor = UIWindow
@MainActor @preconcurrency public protocol ASAuthorizationControllerPresentationContextProviding: NSObjectProtocol {
    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor
}
@MainActor @preconcurrency public protocol ASAuthorizationControllerDelegate: NSObjectProtocol {
    func authorizationController(
        controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization)
    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: any Error)
}
extension ASAuthorizationControllerDelegate {
    public func authorizationController(
        controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization
    ) {}
    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: any Error) {}
}
/// Answers as if the person closed the sheet that asks for the Apple account.
@MainActor @preconcurrency open class ASAuthorizationController: NSObject {
    public let authorizationRequests: [ASAuthorizationRequest]
    open weak var delegate: (any ASAuthorizationControllerDelegate)?
    open weak var presentationContextProvider: (any ASAuthorizationControllerPresentationContextProviding)?
    public init(authorizationRequests: [ASAuthorizationRequest]) { self.authorizationRequests = authorizationRequests }
    open func performRequests() {
        Task {
            delegate?.authorizationController(controller: self, didCompleteWithError: ASAuthorizationError(.canceled))
        }
    }
}
