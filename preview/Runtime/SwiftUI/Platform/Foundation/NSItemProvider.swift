/// Something that can be made from the data of an item provider, such as an image.
public protocol NSItemProviderReading: AnyObject {
    static var readableTypeIdentifiersForItemProvider: [String] { get }
    static func object(withItemProviderData data: Data, typeIdentifier: String) throws -> Self
}

/// Data that another part of the system offers and that is read once it is needed.
public final class NSItemProvider: NSObject, @unchecked Sendable {
    public private(set) var registeredTypeIdentifiers: [String] = []
    public var suggestedName: String?
    private var loaders: [String: () async throws -> Data] = [:]
    /// What it was made with.
    let object: Any?

    public override init() { object = nil }
    /// Texts, addresses and images can be loaded again. Anything else only goes from one view of the app to another.
    public init(object: Any) {
        let (type, data): (UTType?, Data?) =
            switch object {
            case let text as String: (.utf8PlainText, Data(text.utf8))
            case let text as NSString: (.utf8PlainText, Data("\(text)".utf8))
            case let url as URL: (.url, Data(url.absoluteString.utf8))
            case let url as NSURL: (.url, Data((url.absoluteString ?? "").utf8))
            case let image as UIImage: (.png, image.pngData())
            case let data as Data: (.data, data)
            default: (nil, nil)
            }
        self.object = (object as? NSString).map { "\($0)" } ?? object
        if let type, let data {
            registeredTypeIdentifiers = [type.identifier]
            loaders = [type.identifier: { data }]
        }
    }
    init(_ type: String, name: String, load: @escaping () async throws -> Data) {
        object = nil
        registeredTypeIdentifiers = [type]
        suggestedName = (name as NSString).deletingPathExtension
        loaders = [type: load]
    }
    public func registeredTypeIdentifiers(conformingTo type: String) -> [String] {
        registeredTypeIdentifiers.filter { Self.conforms($0, type) }
    }
    private static func conforms(_ type: String, _ other: String) -> Bool {
        type == other || UTType(type).map { t in UTType(other).map(t.conforms) ?? false } ?? false
    }
    public func hasItemConformingToTypeIdentifier(_ type: String) -> Bool {
        registeredTypeIdentifiers.contains { Self.conforms($0, type) }
    }
    public func canLoadObject(ofClass type: any NSItemProviderReading.Type) -> Bool {
        type.readableTypeIdentifiersForItemProvider.contains(where: hasItemConformingToTypeIdentifier)
    }

    private struct Missing: LocalizedError {
        let type: String
        var errorDescription: String? { "Cannot load representation of type \(type)" }
    }
    private func data(_ type: String) async throws -> (Data, String) {
        guard let own = registeredTypeIdentifiers.first(where: { Self.conforms($0, type) }), let load = loaders[own]
        else { throw Missing(type: type) }
        return (try await load(), own)
    }
    private func finish(_ work: @escaping () async -> Void) -> Progress {
        nonisolated(unsafe) let work = work
        Task { @MainActor in await work() }
        return Progress(totalUnitCount: 1)
    }
    @discardableResult public func loadDataRepresentation(
        forTypeIdentifier type: String, completionHandler f: @escaping @Sendable (Data?, (any Error)?) -> Void
    ) -> Progress {
        finish { do { f(try await self.data(type).0, nil) } catch { f(nil, error) } }
    }
    @discardableResult public func loadDataRepresentation(
        for type: UTType, completionHandler f: @escaping @Sendable (Data?, (any Error)?) -> Void
    ) -> Progress { loadDataRepresentation(forTypeIdentifier: type.identifier, completionHandler: f) }
    /// The file is only there until the closure returns.
    @discardableResult public func loadFileRepresentation(
        forTypeIdentifier type: String, completionHandler f: @escaping @Sendable (URL?, (any Error)?) -> Void
    ) -> Progress {
        finish { [suggestedName] in
            do {
                let (data, own) = try await self.data(type)
                let kind = UTType(own) ?? .data
                let name = (suggestedName ?? "file") + (kind.preferredFilenameExtension.map { "." + $0 } ?? "")
                let file = try _Transfer(type: kind, name: name, data: data).write()
                f(file, nil)
                try? FileManager.default.removeItem(at: file)
            } catch { f(nil, error) }
        }
    }
    @discardableResult public func loadObject(
        ofClass type: any NSItemProviderReading.Type,
        completionHandler f: @escaping @Sendable ((any NSItemProviderReading)?, (any Error)?) -> Void
    ) -> Progress {
        finish {
            do {
                let wanted = type.readableTypeIdentifiersForItemProvider
                guard let first = wanted.first(where: self.hasItemConformingToTypeIdentifier) else {
                    throw Missing(type: wanted.first ?? "")
                }
                let (data, own) = try await self.data(first)
                f(try type.object(withItemProviderData: data, typeIdentifier: own), nil)
            } catch { f(nil, error) }
        }
    }
    @discardableResult public func loadTransferable<T: Transferable>(
        type: T.Type, completionHandler f: @escaping @Sendable (Result<T, any Error>) -> Void
    ) -> Progress {
        finish { [suggestedName] in
            do {
                if let item = self.object as? T { return f(.success(item)) }
                let (data, own) = try await self.data(self.registeredTypeIdentifiers.first ?? "public.item")
                let transfer = _Transfer(type: UTType(own) ?? .data, name: suggestedName ?? "", data: data)
                guard let item = try await T.transferRepresentation._readAny(transfer) as? T else {
                    throw Missing(type: own)
                }
                f(.success(item))
            } catch { f(.failure(error)) }
        }
    }
}

extension NSItemProvider {
    public func canLoadObject<T: Transferable>(ofClass type: T.Type) -> Bool {
        hasItemConformingToTypeIdentifier((type is URL.Type ? UTType.url : .text).identifier)
    }
    /// Reads what Swift has a type of its own for: texts and addresses.
    @discardableResult public func loadObject<T: Transferable>(
        ofClass type: T.Type, completionHandler f: @escaping @Sendable (T?, (any Error)?) -> Void
    ) -> Progress {
        loadTransferable(type: type) {
            switch $0 {
            case .success(let item): f(item, nil)
            case .failure(let error): f(nil, error)
            }
        }
    }
}

extension NSString: NSItemProviderReading {
    public static var readableTypeIdentifiersForItemProvider: [String] { [UTType.text.identifier] }
    public static func object(withItemProviderData data: Data, typeIdentifier: String) throws -> Self {
        guard let text = NSString(string: String(decoding: data, as: UTF8.self)) as? Self else { throw TransferError() }
        return text
    }
}

extension UIImage: NSItemProviderReading {
    public static var readableTypeIdentifiersForItemProvider: [String] { [UTType.image.identifier] }
    public static func object(withItemProviderData data: Data, typeIdentifier: String) throws -> Self {
        guard let image = UIImage(data: data) as? Self else { throw TransferError() }
        return image
    }
}
