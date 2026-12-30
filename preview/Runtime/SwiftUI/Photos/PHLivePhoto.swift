public enum PHImageContentMode: Int, Sendable {
    case aspectFit, aspectFill
    public static let `default` = Self.aspectFit
}
public let PHLivePhotoInfoErrorKey = "PHLivePhotoInfoErrorKey"
public let PHLivePhotoInfoIsDegradedKey = "PHLivePhotoInfoIsDegradedKey"
public let PHLivePhotoInfoCancelledKey = "PHLivePhotoInfoCancelledKey"
public typealias PHLivePhotoRequestID = Int32

/// A photo that moves. The preview cannot play films yet, so nothing makes one.
public final class PHLivePhoto: NSObject, @unchecked Sendable {
    public let size = CGSize.zero
    private override init() {}
    @discardableResult public static func request(
        withResourceFileURLs urls: [URL], placeholderImage: UIImage?, targetSize: CGSize,
        contentMode: PHImageContentMode,
        resultHandler f: @escaping (PHLivePhoto?, [AnyHashable: Any]) -> Void
    ) -> PHLivePhotoRequestID {
        Host.warn("Live Photos are not supported yet")
        _later(0) { f(nil, [PHLivePhotoInfoErrorKey: CocoaError(.featureUnsupported) as NSError]) }
        return 0
    }
}
@MainActor open class PHLivePhotoView: UIView {
    open var livePhoto: PHLivePhoto?
    open var isMuted = false
}
