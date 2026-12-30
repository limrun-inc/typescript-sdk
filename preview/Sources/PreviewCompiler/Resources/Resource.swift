import Foundation

/// A file or folder that an app or a package brings along.
public struct Resource: Hashable, Sendable {
    public var url: URL
    /// Where it goes in the bundle, such as "guide.html" or "fr.lproj/guide.html".
    var path: String

    /// Xcode puts files next to each other whatever folder they were in, except for the folder of a language.
    init(_ url: URL) {
        self.url = url
        let folder = url.deletingLastPathComponent()
        let language = folder.pathExtension == "lproj" ? folder.lastPathComponent + "/" : ""
        path = language + url.lastPathComponent
    }

    /// A folder or file that keeps its own name and what is in it.
    init(copying url: URL) {
        self.url = url
        path = url.lastPathComponent
    }

    /// Whether it is a Core Data model, which is a folder.
    static func isDataModel(_ file: URL) -> Bool { ["xcdatamodeld", "xcdatamodel"].contains(file.pathExtension) }

    /// Files that a build reads and an app never gets to see.
    static func isForBuilding(_ file: URL) -> Bool {
        let name = file.lastPathComponent
        return name.hasPrefix(".")
            || ["Info.plist", "Package.swift", "Package.resolved", "README.md", "LICENSE", "project.yml"].contains(name)
            || [
                "entitlements", "xcconfig", "h", "m", "storyboard", "xib", "xcprivacy", "docc", "storekit",
            ]
            .contains(file.pathExtension)
    }
}
