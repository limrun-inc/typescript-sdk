// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "PhraseKit",
    defaultLocalization: "en",
    platforms: [.iOS(.v17)],
    products: [.library(name: "PhraseKit", targets: ["PhraseKit"])],
    targets: [
        .target(name: "PhraseModel", resources: [.copy("phrases.json")]),
        .target(name: "PhraseKit", dependencies: ["PhraseModel"], resources: [.process("Resources")]),
    ]
)
