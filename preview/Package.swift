// swift-tools-version: 6.0
import PackageDescription

// SwiftSyntax comes prebuilt with the toolchain that Scripts/setup.sh downloads.
// Build with Scripts/build.sh, which uses that toolchain and also builds the WebAssembly runtime.
let host = "\(Context.packageDirectory)/.toolchain/usr/lib/swift/host"
let syntax: [SwiftSetting] = [
    .unsafeFlags(["-I", host]), .enableUpcomingFeature("BareSlashRegexLiterals"),
]
let syntaxLibraries: [LinkerSetting] = [
    .unsafeFlags(["-L", host, "-lSwiftSyntax", "-lSwiftParser", "-Xlinker", "-rpath", "-Xlinker", host])
]

let package = Package(
    name: "swiftui-web",
    platforms: [.macOS(.v14)],
    products: [.executable(name: "swiftui-web", targets: ["swiftui-web"])],
    dependencies: [.package(url: "https://github.com/apple/xcode-project-format", exact: "0.1.0")],
    targets: [
        .target(
            name: "PreviewCompiler",
            dependencies: [.product(name: "XcodeProjectFormat", package: "xcode-project-format")],
            swiftSettings: syntax, linkerSettings: syntaxLibraries),
        .target(name: "PreviewServer"),
        .target(name: "Scenarios", swiftSettings: [.enableUpcomingFeature("BareSlashRegexLiterals")]),
        // Comparing pictures pixel by pixel takes most of the time of the tests when it is not optimized.
        .target(name: "Videos", swiftSettings: [.unsafeFlags(["-O"])]),
        .executableTarget(name: "slow-video", dependencies: ["Videos"]),
        .executableTarget(
            name: "swiftui-web", dependencies: ["PreviewCompiler", "PreviewServer"], swiftSettings: syntax),
        .testTarget(name: "PreviewCompilerTests", dependencies: ["PreviewCompiler"], swiftSettings: syntax),
        .testTarget(
            name: "BrowserTests", dependencies: ["PreviewCompiler", "PreviewServer", "Scenarios", "Videos"],
            resources: [.copy("Support/clock.js"), .copy("Support/inspect.js")], swiftSettings: syntax),
        .testTarget(name: "ScenariosTests", dependencies: ["Scenarios"]),
    ],
    swiftLanguageModes: [.v5]
)
