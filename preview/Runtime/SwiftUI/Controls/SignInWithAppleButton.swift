/// The button without Apple's logo, which is not ours to draw. Whoever presses it is turned down.
public struct SignInWithAppleButton: View {
    public struct Label: Sendable {
        let text: String
        public static let signIn = Label(text: "Sign in with Apple"), signUp = Label(text: "Sign up with Apple"),
            `continue` = Label(text: "Continue with Apple")
    }
    public struct Style: Sendable, Equatable {
        let isDark: Bool, hasLine: Bool
        public static let black = Style(isDark: true, hasLine: false), white = Style(isDark: false, hasLine: false),
            whiteOutline = Style(isDark: false, hasLine: true)
    }
    let label: Label, request: (ASAuthorizationAppleIDRequest) -> Void
    let completion: (Result<ASAuthorization, any Error>) -> Void
    @Environment(\.signInWithAppleButtonStyle) private var style
    public init(
        _ label: Label = .signIn, onRequest: @escaping (ASAuthorizationAppleIDRequest) -> Void,
        onCompletion: @escaping (Result<ASAuthorization, any Error>) -> Void
    ) {
        self.label = label
        request = onRequest
        completion = onCompletion
    }
    public var body: some View {
        Button {
            request(ASAuthorizationAppleIDProvider().createRequest())
            Task { completion(.failure(ASAuthorizationError(.canceled))) }
        } label: {
            let shape = RoundedRectangle(cornerRadius: 6)
            shape.fill(style.isDark ? .black : .white)
                .overlay { if style.hasLine { shape.strokeBorder(.black, lineWidth: 0.5) } }
                .overlay {
                    GeometryReader { place in
                        Text(verbatim: label.text)
                            .font(.system(size: place.size.height * 0.4, weight: .medium)).lineLimit(1)
                            .minimumScaleFactor(0.5)
                            .foregroundStyle(style.isDark ? .white : .black)
                            .frame(width: place.size.width, height: place.size.height)
                    }
                }
                .frame(minWidth: 140, minHeight: 30, idealHeight: 30)
        }
        .buttonStyle(.plain)
    }
}

private struct SignInStyleKey: EnvironmentKey {
    static var defaultValue: SignInWithAppleButton.Style { .black }
}
extension EnvironmentValues {
    fileprivate(set) var signInWithAppleButtonStyle: SignInWithAppleButton.Style {
        get { self[SignInStyleKey.self] }
        set { self[SignInStyleKey.self] = newValue }
    }
}
extension View {
    public func signInWithAppleButtonStyle(_ style: SignInWithAppleButton.Style) -> some View {
        environment(\.signInWithAppleButtonStyle, style)
    }
}
