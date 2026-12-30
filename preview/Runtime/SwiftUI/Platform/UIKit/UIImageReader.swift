/// Reads images from files, as `UIImage` does. There is no wider range of brightness here.
public final class UIImageReader: Sendable {
    public struct Configuration: Sendable {
        public var prefersHighDynamicRange = false, preparesImagesForDisplay = false, pixelsPerInch: CGFloat = 0
        public init() {}
    }
    public static let `default` = UIImageReader(configuration: Configuration())
    public let configuration: Configuration
    public init(configuration: Configuration) { self.configuration = configuration }
    public func image(data: Data) -> UIImage? { UIImage(data: data) }
    public func image(contentsOf url: URL) -> UIImage? { (try? Data(contentsOf: url)).flatMap { UIImage(data: $0) } }
}
extension UIImage {
    // Layouts of views do not look at these.
    public func withAlignmentRectInsets(_ insets: UIEdgeInsets) -> UIImage { self }
    public var isHighDynamicRange: Bool { false }
    public func imageRestrictedToStandardDynamicRange() -> UIImage { self }
    public convenience init(ciImage: CIImage) { self.init(ciImage: ciImage, scale: 1, orientation: .up) }
    public convenience init(ciImage image: CIImage, scale: CGFloat, orientation: Orientation) {
        self.init(
            cgImage: CIContext().createCGImage(image, from: image.extent) ?? CGImage.clear, scale: scale,
            orientation: orientation)
    }
    /// An image made from one of Core Image's has a `cgImage` here right away, so this is always nil.
    public var ciImage: CIImage? { nil }
}
extension CGImage {
    static let clear = CGImage(Picture(.pixels([0, 0, 0, 0]), width: 1, height: 1))
}
/// An image in the middle of a text.
open class NSTextAttachment: NSObject, @unchecked Sendable {
    open var image: UIImage?, bounds = CGRect.zero, contents: Data?, fileType: String?
    public init(data: Data?, ofType type: String?) { (contents, fileType) = (data, type) }
    public convenience init(image: UIImage) {
        self.init(data: nil, ofType: nil)
        self.image = image
    }
    public override convenience init() { self.init(data: nil, ofType: nil) }
}
