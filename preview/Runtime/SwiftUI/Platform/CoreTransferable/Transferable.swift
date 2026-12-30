/// Something that can come from another app or go there, such as a picked photo.
public protocol Transferable {
    associatedtype Representation: TransferRepresentation
    @TransferRepresentationBuilder<Self> static var transferRepresentation: Representation { get }
}

/// A file or data that is offered in one type.
public struct _Transfer {
    let type: UTType, name: String, data: Data
}

public protocol TransferRepresentation<Item> {
    associatedtype Item: Transferable
    /// Makes the item from what is offered. Nil means that this representation reads another type.
    func _read(_ transfer: _Transfer) async throws -> Item?
}

/// Tries each representation in turn.
public struct _TransferRepresentations<Item: Transferable>: TransferRepresentation {
    let all: [any TransferRepresentation<Item>]
    public func _read(_ transfer: _Transfer) async throws -> Item? {
        for representation in all { if let item = try await representation._read(transfer) { return item } }
        return nil
    }
}

@resultBuilder public enum TransferRepresentationBuilder<Item: Transferable> {
    public static func buildExpression<R: TransferRepresentation>(_ r: R) -> R where R.Item == Item { r }
    public static func buildBlock<R: TransferRepresentation>(_ r: R) -> R where R.Item == Item { r }
    public static func buildBlock(_ r: any TransferRepresentation<Item>...) -> _TransferRepresentations<Item> {
        .init(all: r)
    }
}

public struct DataRepresentation<Item: Transferable>: TransferRepresentation {
    let type: UTType, importing: ((Data) async throws -> Item)?
    public init(
        contentType: UTType, exporting: @escaping @Sendable (Item) async throws -> Data,
        importing: @escaping @Sendable (Data) async throws -> Item
    ) {
        type = contentType
        self.importing = importing
    }
    public init(importedContentType: UTType, importing: @escaping @Sendable (Data) async throws -> Item) {
        type = importedContentType
        self.importing = importing
    }
    public init(exportedContentType: UTType, exporting: @escaping @Sendable (Item) async throws -> Data) {
        type = exportedContentType
        importing = nil
    }
    public func _read(_ transfer: _Transfer) async throws -> Item? {
        transfer.type.conforms(to: type) ? try await importing?(transfer.data) : nil
    }
}

public struct ReceivedTransferredFile: Sendable {
    public let file: URL, isOriginalFile = false
}
public struct SentTransferredFile: Sendable {
    public let file: URL, allowAccessingOriginalFile: Bool
    public init(_ file: URL, allowAccessingOriginalFile: Bool = false) {
        self.file = file
        self.allowAccessingOriginalFile = allowAccessingOriginalFile
    }
}

public struct FileRepresentation<Item: Transferable>: TransferRepresentation {
    let type: UTType, importing: ((ReceivedTransferredFile) async throws -> Item)?
    public init(
        contentType: UTType, shouldAttemptToOpenInPlace: Bool = false,
        exporting: @escaping @Sendable (Item) async throws -> SentTransferredFile,
        importing: @escaping @Sendable (ReceivedTransferredFile) async throws -> Item
    ) {
        type = contentType
        self.importing = importing
    }
    public init(
        importedContentType: UTType, shouldAttemptToOpenInPlace: Bool = false,
        importing: @escaping @Sendable (ReceivedTransferredFile) async throws -> Item
    ) {
        type = importedContentType
        self.importing = importing
    }
    public init(
        exportedContentType: UTType, shouldAllowToOpenInPlace: Bool = false,
        exporting: @escaping @Sendable (Item) async throws -> SentTransferredFile
    ) {
        type = exportedContentType
        importing = nil
    }
    public func _read(_ transfer: _Transfer) async throws -> Item? {
        guard transfer.type.conforms(to: type), let importing else { return nil }
        // Like on iOS, the file is gone afterwards unless the app copied it.
        let file = try transfer.write()
        defer { try? FileManager.default.removeItem(at: file) }
        return try await importing(ReceivedTransferredFile(file: file))
    }
}
extension _Transfer {
    func write() throws -> URL {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appendingPathComponent(name.isEmpty ? "file" : name)
        try data.write(to: file)
        return file
    }
}

public struct CodableRepresentation<Item: Transferable & Codable>: TransferRepresentation {
    let type: UTType
    public init(for item: Item.Type = Item.self, contentType: UTType) { type = contentType }
    public func _read(_ transfer: _Transfer) async throws -> Item? {
        transfer.type.conforms(to: type) ? try JSONDecoder().decode(Item.self, from: transfer.data) : nil
    }
}

public struct ProxyRepresentation<Item: Transferable, Proxy: Transferable>: TransferRepresentation {
    let importing: ((Proxy) async throws -> Item)?
    public init(
        exporting: @escaping @Sendable (Item) async throws -> Proxy,
        importing: @escaping @Sendable (Proxy) async throws -> Item
    ) { self.importing = importing }
    public init(exporting: @escaping @Sendable (Item) async throws -> Proxy) { importing = nil }
    public init(importing: @escaping @Sendable (Proxy) async throws -> Item) { self.importing = importing }
    public func _read(_ transfer: _Transfer) async throws -> Item? {
        guard let importing, let proxy = try await Proxy.transferRepresentation._readAny(transfer) as? Proxy else {
            return nil
        }
        return try await importing(proxy)
    }
}
extension TransferRepresentation {
    func _readAny(_ transfer: _Transfer) async throws -> Any? { try await _read(transfer) }
}

extension Data: Transferable {
    public static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(importedContentType: .item) { $0 }
    }
}
extension String: Transferable {
    public static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(importedContentType: .text) { String(decoding: $0, as: UTF8.self) }
    }
}
extension URL: Transferable {
    public static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(importedContentType: .item) { received in
            // An address has nothing to clean up after itself, so its file stays.
            let copy = received.file.deletingLastPathComponent().appendingPathComponent(
                "kept-" + received.file.lastPathComponent)
            try FileManager.default.copyItem(at: received.file, to: copy)
            return copy
        }
    }
}
public struct TransferError: Error {}
extension Image: Transferable {
    /// iOS takes only PNG here. This takes what the browser can show, because its file picker converts nothing.
    public static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(importedContentType: .image) { data in
            guard let image = UIImage(data: data) else { throw TransferError() }
            return Image(uiImage: image)
        }
    }
}
