import PhraseKit
import SwiftUI

@main
struct PhrasebookApp: App {
    var body: some Scene { WindowGroup { ContentView() } }
}

struct ContentView: View {
    @State private var language = Bundle.main.preferredLocalizations.first ?? "en"

    var body: some View {
        VStack(spacing: 0) {
            Picker("Language", selection: $language) {
                Text(verbatim: "English").tag("en")
                Text(verbatim: "Français").tag("fr")
            }
            .pickerStyle(.segmented)
            .padding()
            PhraseList(about: about)
        }
        .environment(\.locale, Locale(identifier: language))
    }

    /// A file that comes in two languages.
    private var about: String {
        let folder = Bundle.main.path(forResource: language, ofType: "lproj").flatMap(Bundle.init(path:))
        guard let file = folder?.url(forResource: "about", withExtension: "txt"),
            let text = try? String(contentsOf: file, encoding: .utf8)
        else { return "about.txt is missing" }
        return text.trimmingCharacters(in: .whitespacesAndNewlines)
    }
}

struct PhraseList: View {
    let about: String
    @State private var learned: Set<String> = []

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            Text("Travel phrases").font(.title2.bold())
            ForEach(Phrase.all) { phrase in
                Button {
                    learned.formSymmetricDifference([phrase.id])
                } label: {
                    PhraseRow(phrase: phrase, isLearned: learned.contains(phrase.id))
                }
                .buttonStyle(.plain)
            }
            Divider()
            Text("\(learned.count) phrases learned").font(.headline)
            Text("\(learned.count) of \(Phrase.all.count) phrases in \(Phrase.places) places")
            Text("About **\(1250)** people say these each day.")
            Text("Tap a phrase to **learn** it.").foregroundStyle(.secondary)
            Text(verbatim: about).font(.footnote).foregroundStyle(.secondary)
            Spacer()
            Text("Version \(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "")")
                .font(.footnote)
        }
        .padding(.horizontal)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

#Preview { ContentView() }
