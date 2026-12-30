public let CIDetectorTypeQRCode = "CIDetectorTypeQRCode"
public let CIDetectorTypeFace = "CIDetectorTypeFace"
public let CIDetectorTypeText = "CIDetectorTypeText"
public let CIDetectorTypeRectangle = "CIDetectorTypeRectangle"
public let CIDetectorAccuracy = "CIDetectorAccuracy"
public let CIDetectorAccuracyHigh = "CIDetectorAccuracyHigh"
public let CIDetectorAccuracyLow = "CIDetectorAccuracyLow"
public let CIDetectorTracking = "CIDetectorTracking"

/// Finds nothing in any image.
open class CIDetector: NSObject {
    public init?(ofType type: String, context: CIContext?, options: [String: Any]? = nil) {}
    open func features(in image: CIImage, options: [String: Any]? = nil) -> [CIFeature] {
        Host.warn("CIDetector finds nothing in the preview")
        return []
    }
}
open class CIFeature: NSObject, @unchecked Sendable {
    public let type = "", bounds = CGRect.zero
    fileprivate override init() {}
}
public final class CIQRCodeFeature: CIFeature, @unchecked Sendable {
    public let messageString: String? = nil
    public let topLeft = CGPoint.zero, topRight = CGPoint.zero, bottomLeft = CGPoint.zero, bottomRight = CGPoint.zero
}
public final class CIFaceFeature: CIFeature, @unchecked Sendable {
    public let hasSmile = false, hasLeftEyePosition = false, hasRightEyePosition = false
}
