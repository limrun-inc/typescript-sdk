/// What the picker shows. The browser's picker can only tell images from videos.
public struct PHPickerFilter: Equatable, Hashable, Sendable {
    let types: Set<String>
    public static let images = Self(types: ["image/*"]), videos = Self(types: ["video/*"]),
        livePhotos = Self(types: ["image/*"]), screenshots = Self(types: ["image/*"]),
        panoramas = Self(types: ["image/*"]), depthEffectPhotos = Self(types: ["image/*"]),
        bursts = Self(types: ["image/*"]), screenRecordings = Self(types: ["video/*"]),
        cinematicVideos = Self(types: ["video/*"]), slomoVideos = Self(types: ["video/*"]),
        timelapseVideos = Self(types: ["video/*"]), spatialMedia = Self(types: ["image/*", "video/*"])
    public static func any(of filters: [Self]) -> Self { Self(types: filters.reduce([]) { $0.union($1.types) }) }
    public static func all(of filters: [Self]) -> Self {
        Self(types: filters.dropFirst().reduce(filters.first?.types ?? []) { $0.intersection($1.types) })
    }
    public static func not(_ filter: Self) -> Self {
        Self(types: Set(["image/*", "video/*"]).subtracting(filter.types))
    }
}

extension PickedFile {
    static func pick(_ filter: PHPickerFilter?, limit: Int) async -> [PickedFile] {
        await pick((filter?.types ?? ["image/*", "video/*"]).sorted().joined(separator: ","), limit: limit)
    }
}

public enum PHAuthorizationStatus: Int, Sendable { case notDetermined, restricted, denied, authorized, limited }
public enum PHAccessLevel: Int, Sendable { case addOnly = 1, readWrite }

/// The page has no photo library. Apps may ask for access, and find nothing in it.
public final class PHPhotoLibrary: NSObject, @unchecked Sendable {
    private static let one = PHPhotoLibrary()
    nonisolated(unsafe) private static var status = PHAuthorizationStatus.notDetermined
    public static func shared() -> PHPhotoLibrary { one }
    public static func authorizationStatus() -> PHAuthorizationStatus { status }
    public static func authorizationStatus(for level: PHAccessLevel) -> PHAuthorizationStatus { status }
    public static func requestAuthorization(_ f: @escaping @Sendable (PHAuthorizationStatus) -> Void) {
        status = .authorized
        Task { @MainActor in f(.authorized) }
    }
    public static func requestAuthorization(
        for level: PHAccessLevel, handler: @escaping @Sendable (PHAuthorizationStatus) -> Void
    ) { requestAuthorization(handler) }
    @discardableResult public static func requestAuthorization(for level: PHAccessLevel) async -> PHAuthorizationStatus
    {
        status = .authorized
        return status
    }
}

public enum PHAssetMediaType: Int, Sendable { case unknown, image, video, audio }
public final class PHAsset: NSObject, @unchecked Sendable {
    public let localIdentifier: String
    public var mediaType: PHAssetMediaType { .unknown }
    public var pixelWidth: Int { 0 }
    public var pixelHeight: Int { 0 }
    public var creationDate: Date? { nil }
    init(_ id: String) { localIdentifier = id }
    public static func fetchAssets(with options: PHFetchOptions?) -> PHFetchResult<PHAsset> { .init() }
    public static func fetchAssets(with type: PHAssetMediaType, options: PHFetchOptions?) -> PHFetchResult<PHAsset> {
        .init()
    }
    public static func fetchAssets(
        withLocalIdentifiers ids: [String], options: PHFetchOptions?
    ) -> PHFetchResult<PHAsset> { .init() }
}
public final class PHFetchOptions: NSObject {
    public var sortDescriptors: [Any]?, predicate: Any?, fetchLimit = 0
}
public final class PHFetchResult<T: AnyObject>: NSObject {
    public var count: Int { 0 }
    public var firstObject: T? { nil }
    public var lastObject: T? { nil }
    public func enumerateObjects(_ f: @escaping (T, Int, UnsafeMutablePointer<Bool>) -> Void) {}
}
