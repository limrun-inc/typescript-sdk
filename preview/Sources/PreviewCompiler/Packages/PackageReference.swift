import Foundation
import XcodeProjectFormat

/// A Swift package that a project names.
enum PackageReference: Hashable {
    case local(URL)
    /// An address and the versions it may have, written as in a `Package.swift`.
    case remote(String, String)

    /// The dependency as a line of a `Package.swift`.
    var declaration: String {
        switch self {
        case .local(let folder): ".package(path: \(Self.quoted(folder.path)))"
        case .remote(let address, let requirement): ".package(url: \(Self.quoted(address)), \(requirement))"
        }
    }

    /// Reads the versions as Xcode writes them in a project.
    static func requirement(_ entry: [String: String]) -> String? {
        func text(_ key: String) -> String? { entry[key].map(quoted) }
        switch entry["kind"] {
        case "upToNextMajorVersion": return text("minimumVersion").map { "from: \($0)" }
        case "upToNextMinorVersion": return text("minimumVersion").map { ".upToNextMinor(from: \($0))" }
        case "exactVersion": return text("version").map { "exact: \($0)" }
        case "versionRange":
            guard let low = text("minimumVersion"), let high = text("maximumVersion") else { return nil }
            return "\(low)..<\(high)"
        case "branch": return text("branch").map { "branch: \($0)" }
        case "revision": return text("revision").map { "revision: \($0)" }
        default: return nil
        }
    }

    static func versions(_ versions: XCSchema.SwiftPackageVersionConstraint) -> String {
        switch versions {
        case .upToNextMajorVersion(let version): "from: \(quoted(version))"
        case .upToNextMinorVersion(let version): ".upToNextMinor(from: \(quoted(version)))"
        case .version(let version): "exact: \(quoted(version))"
        case .versionRange(let low, let high): "\(quoted(low))..<\(quoted(high))"
        case .branch(let name): "branch: \(quoted(name))"
        case .revision(let name): "revision: \(quoted(name))"
        }
    }

    private static func quoted(_ text: String) -> String {
        "\"" + text.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"") + "\""
    }
}

/// Which target of an opened package to show.
struct PackageTargetChoice {
    var folder: URL
    /// The name given with `--target`.
    var name: String?
}
