import SwiftUI

struct SettingsView: View {
    enum Theme: String, CaseIterable, Identifiable {
        case system, light, dark
        var id: Self { self }
    }
    @AppStorage("name") private var name = ""
    @AppStorage("alerts") private var alerts = true
    @State private var theme = Theme.system
    @State private var units = 0
    @State private var date = Date(timeIntervalSince1970: 1_800_000_000)
    @State private var confirm = false
    var body: some View {
        NavigationStack {
            Form {
                Section("Profile") {
                    TextField("Name", text: $name)
                    if !name.isEmpty { Text("Hello, \(name)!") }
                }
                Section {
                    Toggle("Notifications", isOn: $alerts)
                    Picker("Theme", selection: $theme) {
                        ForEach(Theme.allCases) { Text($0.rawValue.capitalized).tag($0) }
                    }
                    Picker("Units", selection: $units) {
                        Text("Metric").tag(0)
                        Text("Imperial").tag(1)
                    }.pickerStyle(.segmented)
                    DatePicker("Reminder", selection: $date, displayedComponents: .date)
                } footer: {
                    Text("Changes are saved on this device.")
                }
                Section {
                    Menu("More") {
                        Button("Copy", systemImage: "doc.on.doc") {}
                        Button("Remove", systemImage: "trash", role: .destructive) {}
                    }
                    Button("Reset everything", role: .destructive) { confirm = true }
                }
            }
            .navigationTitle("Settings")
            .preferredColorScheme(theme == .system ? nil : theme == .dark ? .dark : .light)
            .confirmationDialog("Reset?", isPresented: $confirm, titleVisibility: .visible) {
                Button("Reset", role: .destructive) {
                    name = ""
                    alerts = true
                }
            } message: {
                Text("This clears your name.")
            }
        }
    }
}

struct SettingsView_Previews: PreviewProvider { static var previews: some View { SettingsView() } }
