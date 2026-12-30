/// How a target wants its Swift compiled.
struct SwiftSettings: Codable, Equatable {
    var version = "5"
    /// Whether declarations belong to the main actor unless they say otherwise.
    var mainActor = false
    /// Active compilation conditions, as passed with `-D`.
    var conditions: [String] = []
    /// Upcoming Swift features the target turns on.
    var features: [String] = []
    var experimentalFeatures: [String] = []

    /// Fetched packages are built as for the App Store: what they add to debug builds is for the people who write them.
    var isDebug = true

    var arguments: [String] {
        var arguments = ["-swift-version", version] + (isDebug ? ["-D", "DEBUG"] : [])
        if mainActor { arguments += ["-default-isolation", "MainActor"] }
        for condition in conditions where condition != "DEBUG" { arguments += ["-D", condition] }
        for feature in features { arguments += ["-enable-upcoming-feature", feature] }
        for feature in experimentalFeatures { arguments += ["-enable-experimental-feature", feature] }
        return arguments
    }
}
