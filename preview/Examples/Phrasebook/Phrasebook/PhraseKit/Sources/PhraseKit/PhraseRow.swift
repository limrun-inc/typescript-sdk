@_exported import PhraseModel
import SwiftUI

public struct PhraseRow: View {
    private let phrase: Phrase
    private let isLearned: Bool

    public init(phrase: Phrase, isLearned: Bool) {
        self.phrase = phrase
        self.isLearned = isLearned
    }

    public var body: some View {
        HStack {
            Image(systemName: phrase.symbol).frame(width: 32)
            Text(LocalizedStringKey(phrase.id), bundle: .module)
            Spacer()
            if isLearned {
                Text("Learned", bundle: .module).font(.footnote.bold())
                    .foregroundStyle(Color("Learned", bundle: .module))
            }
        }
        .contentShape(.rect)
    }
}
