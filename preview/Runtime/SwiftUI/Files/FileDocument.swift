public struct FileDocumentReadConfiguration {
    public let contentType: UTType, file: FileWrapper
}
public struct FileDocumentWriteConfiguration {
    public let contentType: UTType, existingFile: FileWrapper?
}

/// A value that can be read from a file and written into one.
@preconcurrency public protocol FileDocument: Sendable {
    typealias ReadConfiguration = FileDocumentReadConfiguration
    typealias WriteConfiguration = FileDocumentWriteConfiguration
    static var readableContentTypes: [UTType] { get }
    static var writableContentTypes: [UTType] { get }
    init(configuration: ReadConfiguration) throws
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper
}
extension FileDocument {
    public static var writableContentTypes: [UTType] { readableContentTypes }
}

/// An object that can be read from a file and written into one.
@preconcurrency public protocol ReferenceFileDocument: ObservableObject, Sendable {
    associatedtype Snapshot
    typealias ReadConfiguration = FileDocumentReadConfiguration
    typealias WriteConfiguration = FileDocumentWriteConfiguration
    static var readableContentTypes: [UTType] { get }
    static var writableContentTypes: [UTType] { get }
    init(configuration: ReadConfiguration) throws
    func snapshot(contentType: UTType) throws -> Snapshot
    func fileWrapper(snapshot: Snapshot, configuration: WriteConfiguration) throws -> FileWrapper
}
extension ReferenceFileDocument {
    public static var writableContentTypes: [UTType] { readableContentTypes }
}

/// What is in a file or a folder, without a place on the disk.
open class FileWrapper: @unchecked Sendable {
    public let regularFileContents: Data?, fileWrappers: [String: FileWrapper]?
    open var filename: String?, preferredFilename: String?
    public init(regularFileWithContents data: Data) { (regularFileContents, fileWrappers) = (data, nil) }
    public init(directoryWithFileWrappers files: [String: FileWrapper]) {
        (regularFileContents, fileWrappers) = (nil, files)
    }
    public init(url: URL) throws {
        (regularFileContents, fileWrappers) = (try Data(contentsOf: url), nil)
        (filename, preferredFilename) = (url.lastPathComponent, url.lastPathComponent)
    }
    public var isRegularFile: Bool { regularFileContents != nil }
    public var isDirectory: Bool { fileWrappers != nil }
}
