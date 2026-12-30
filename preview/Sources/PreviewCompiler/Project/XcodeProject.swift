import Foundation

extension Project {
    /// Reads one target of an Xcode project: its files, packages and settings.
    mutating func readXcode(_ project: URL, _ want: String?) throws {
        let files = FileManager.default
        let json = project.appendingPathComponent("project.xcproj")
        let old = project.appendingPathComponent("project.pbxproj")
        if files.fileExists(atPath: json.path) {
            try readJSONProject(json, want)
        } else if files.fileExists(atPath: old.path) {
            try readOldProject(old, want)
        } else {
            let isGenerated = files.fileExists(atPath: root.appendingPathComponent("project.yml").path)
            throw Failure(
                "There is no project file in \(project.path)."
                    + (isGenerated ? " Run xcodegen in \(root.path) to make it from project.yml." : ""))
        }
        let workspaces =
            [project.appendingPathComponent("project.xcworkspace")]
            + ((try? files.contentsOfDirectory(at: root, includingPropertiesForKeys: nil)) ?? []).filter {
                $0.pathExtension == "xcworkspace"
            }
        resolvedPackages = workspaces.map { $0.appendingPathComponent("xcshareddata/swiftpm/Package.resolved") }
            .first { files.fileExists(atPath: $0.path) }
        sources = Array(Set(sources)).sorted { $0.path < $1.path }
        resources = Array(Set(resources)).sorted { ($0.path, $0.url.path) < ($1.path, $1.url.path) }
        let missing = sources.filter { !files.fileExists(atPath: $0.path) }
        if !missing.isEmpty {
            throw Failure(
                "The project uses files that are not there:\n" + missing.map { "  " + $0.path }.joined(separator: "\n"))
        }
    }

    mutating func use(_ target: XcodeTarget, developmentLanguage: String?, base: URL) {
        name = target.name
        settings = target.swiftSettings
        info = target.info(developmentLanguage: developmentLanguage, base: base)
    }

    /// Adds a file that the target compiles or brings along.
    mutating func addFile(_ file: URL, isFolder: Bool) {
        if file.pathExtension == "swift" {
            sources.append(file)
        } else if isFolder {
            resources.append(Resource(copying: file))
        } else if !Resource.isForBuilding(file), FileManager.default.fileExists(atPath: file.path) {
            resources.append(Resource(file))
        }
    }

    /// Adds what the target uses of a folder that Xcode keeps in step with the disk.
    /// - Parameter isMember: Whether the target uses the folder, without the exceptions. If not, it uses only those.
    /// - Parameter whole: Folders inside it that go into the app as they are.
    mutating func addFolder(_ folder: URL, isMember: Bool, exceptions: Set<String>, whole: Set<String>) {
        addFiles(folder) { file in
            let path = String(file.path.dropFirst(folder.path.count + 1))
            if whole.contains(path) { return false }
            return isMember
                ? !exceptions.contains(path)
                : exceptions.contains { $0 == path || $0.hasPrefix(path + "/") || path.hasPrefix($0 + "/") }
        }
        if isMember { resources += whole.sorted().map { Resource(copying: folder.appendingPathComponent($0)) } }
    }

    mutating func addPackage(_ package: PackageReference) {
        if !packages.contains(package) { packages.append(package) }
    }
    /// Before Xcode 15 a package on disk was only a folder in the project.
    mutating func addPackage(ifAt folder: URL) {
        if FileManager.default.fileExists(atPath: folder.path + "/Package.swift") { addPackage(.local(folder)) }
    }
}
