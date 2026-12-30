/// The names that Xcode gives images and colors of a catalog in Swift.
enum AssetSymbol {
    /// - Parameter suffix: `Image` or `Color`, which Xcode leaves out at the end of a name.
    static func name(for asset: String, dropping suffix: String) -> String {
        var words = words(of: asset)
        if let last = words.last {
            if words.count > 1, last.capitalizedFirst == suffix {
                words.removeLast()
            } else if last.hasSuffix(suffix), last != suffix {
                words[words.count - 1] = String(last.dropLast(suffix.count))
            }
        }
        guard let first = words.first else { return "_" }
        let name: String
        if words.contains(where: { $0.contains(where: \.isLowercase) }) {
            name = first.lowercasedStart + words.dropFirst().map(\.capitalizedFirst).joined()
        } else {
            // Names in capitals stay as they are.
            name = words.joined(separator: "_")
        }
        return name.first!.isNumber ? "_" + name : name
    }

    /// Runs of letters and runs of digits.
    private static func words(of name: String) -> [String] {
        var words: [String] = []
        var last: Character?
        for character in name {
            defer { last = character }
            guard character.isLetter || character.isNumber else { continue }
            if let last, last.isLetter && character.isLetter || last.isNumber && character.isNumber {
                words[words.count - 1].append(character)
            } else {
                words.append(String(character))
            }
        }
        return words
    }
}

extension String {
    fileprivate var capitalizedFirst: String { prefix(1).uppercased() + dropFirst() }

    /// `URLIcon` becomes `urlIcon`, `URL` becomes `url`.
    fileprivate var lowercasedStart: String {
        let capitals = prefix(while: \.isUppercase).count
        let count = capitals == self.count ? capitals : max(1, capitals - 1)
        return prefix(count).lowercased() + dropFirst(count)
    }
}
