import SwiftUI

@main
struct SignupApp: App {
    var body: some Scene { WindowGroup { Signup() } }
}

struct Signup: View {
    enum Field { case email, password }
    enum Plan: String, CaseIterable, Identifiable {
        case free = "Free", team = "Team", company = "Company"
        var id: Self { self }
        var price: Int { [.free: 0, .team: 12, .company: 40][self]! }
    }

    @State private var email = ""
    @State private var password = ""
    @State private var plan = Plan.free
    @State private var seats = 5.0
    @State private var agrees = false
    @State private var isSending = false
    @State private var isDone = false
    @FocusState private var focus: Field?

    private var emailProblem: String? {
        email.isEmpty || email.contains("@") ? nil : "This does not look like an email address."
    }
    private var strength: Double { min(1, Double(password.count) / 12) }
    private var isValid: Bool { email.contains("@") && password.count >= 8 && agrees }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Email", text: $email).textInputAutocapitalization(.never).keyboardType(.emailAddress)
                        .autocorrectionDisabled().focused($focus, equals: .email).submitLabel(.next)
                        .onSubmit { focus = .password }
                    SecureField("Password", text: $password).focused($focus, equals: .password)
                    if !password.isEmpty {
                        ProgressView(value: strength).tint(strength < 0.6 ? .orange : .green)
                    }
                } header: {
                    Text("Account")
                } footer: {
                    if let emailProblem {
                        Text(emailProblem).foregroundStyle(.red)
                    } else {
                        Text("Use at least 8 characters.")
                    }
                }
                Section("Plan") {
                    Picker("Plan", selection: $plan.animation()) {
                        ForEach(Plan.allCases) { Text($0.rawValue).tag($0) }
                    }
                    if plan != .free {
                        VStack(alignment: .leading) {
                            Text("\(Int(seats)) seats")
                            Slider(value: $seats, in: 1...20, step: 1) { Text("Seats") }
                        }
                        LabeledContent("Per month", value: plan.price * Int(seats), format: .currency(code: "USD"))
                    }
                }
                Section {
                    Toggle("I agree to the terms", isOn: $agrees)
                    Button(action: send) {
                        HStack {
                            Text("Create account")
                            Spacer()
                            if isSending { ProgressView() }
                        }
                    }
                    .disabled(!isValid || isSending)
                }
            }
            .navigationTitle("Sign Up")
            .alert("Welcome!", isPresented: $isDone) {
                Button("OK") {}
            } message: {
                Text("We sent a message to \(email).")
            }
        }
    }

    private func send() {
        focus = nil
        isSending = true
        Task {
            try? await Task.sleep(for: .seconds(1))
            isSending = false
            isDone = true
        }
    }
}

#Preview { Signup() }
