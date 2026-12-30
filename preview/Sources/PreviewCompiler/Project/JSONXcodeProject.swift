import Foundation
import XcodeProjectFormat

extension Project {
    /// Reads a `project.xcproj`, which Xcode writes since version 27.2.
    mutating func readJSONProject(_ file: URL, _ want: String?) throws {
        let project = try XCSchema.Project(jsonRepresentation: Data(contentsOf: file))
        let names = project.configurations.map(\.name.name)
        let configuration = names.contains("Debug") ? "Debug" : names.first
        func text(_ settings: [String: XCSchema.BuildSetting]) -> [String: String] {
            settings.mapValues {
                switch $0 {
                case .string(let text): text
                case .array(let list): list.joined(separator: " ")
                }
            }
        }
        let all = project.targets.filter { $0.kind == .native }.map(\.commonProperties)
        let targets = all.map {
            XcodeTarget(
                name: $0.name, isApp: $0.productTypeID?.productTypeID == "com.apple.product-type.application",
                layers: [text(project.buildSettings), text($0.buildSettings)], configuration: configuration)
        }
        let index = try XcodeTarget.choice(of: targets, named: want)
        let target = all[index]

        let base = root
        func place(_ path: XCSchema.FilePath, in folder: URL) -> URL {
            let start = path.base == .project ? base : folder
            let place =
                path.base == .absolute ? URL(fileURLWithPath: path.path) : start.appendingPathComponent(path.path)
            return place.standardizedFileURL
        }
        func isUsed(_ files: [XCSchema.ProjectBuildFile]) -> Bool {
            files.contains {
                switch $0.buildPhase {
                case .named(let owner, let kind, _):
                    owner.targetName == target.name && [.sources, .resources].contains(kind)
                case .objectID(let id):
                    target.buildPhases.contains {
                        switch $0 {
                        case .sources(let phase), .resources(let phase): phase.objectID == id
                        default: false
                        }
                    }
                }
            }
        }
        func read(_ references: [XCSchema.Reference], in folder: URL) {
            for reference in references {
                switch reference {
                case .fileReference(let file):
                    let url = place(file.path, in: folder)
                    if isUsed(file.buildFiles) {
                        addFile(url, isFolder: file.explicitFileType?.fileTypeID == "folder")
                    }
                    addPackage(ifAt: url)
                case .group(let group): read(group.children, in: place(group.path, in: folder))
                case .folder(let shown):
                    let exceptions = shown.membershipExceptions.flatMap { exception -> [String] in
                        guard case .target(let set) = exception, set.target.targetName == target.name else { return [] }
                        return set.commonProperties.membershipExceptions.map(\.value)
                    }
                    addFolder(
                        place(shown.path, in: folder),
                        isMember: shown.targets.contains { $0.targetName == target.name },
                        exceptions: Set(exceptions), whole: Set(shown.explicitOpaqueFolders.map(\.value)))
                case .variantGroup(let group) where isUsed(group.buildFiles):
                    // One file in several languages.
                    let here = place(group.path, in: folder)
                    for file in group.children { addFile(place(file.path, in: here), isFolder: false) }
                case .versionGroup(let group) where isUsed(group.buildFiles):
                    addFile(place(group.path, in: folder), isFolder: false)
                case .variantGroup, .versionGroup: break
                }
            }
        }
        read(project.topLevelReferences, in: base)
        for package in project.packages {
            switch package.location {
            case .local(let package):
                addPackage(.local(base.appendingPathComponent(package.path).standardizedFileURL))
            case .remote(let package):
                if let versions = package.versionConstraint {
                    addPackage(.remote(package.repositoryURL, PackageReference.versions(versions)))
                }
            }
        }
        use(targets[index], developmentLanguage: project.localizationInfo.development.languageID, base: base)
    }
}
