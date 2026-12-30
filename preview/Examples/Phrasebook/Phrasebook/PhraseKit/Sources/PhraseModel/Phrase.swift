import Foundation

public struct Phrase: Identifiable, Decodable, Sendable {
    public let id: String
    public let symbol: String
    public let place: String

    public static let all: [Phrase] = {
        guard let file = Bundle.module.url(forResource: "phrases", withExtension: "json"),
            let data = try? Data(contentsOf: file)
        else { return [] }
        return (try? JSONDecoder().decode([Phrase].self, from: data)) ?? []
    }()

    public static var places: Int { Set(all.map(\.place)).count }
}
