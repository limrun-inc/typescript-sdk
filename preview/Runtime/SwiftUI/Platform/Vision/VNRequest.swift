public typealias VNRequestCompletionHandler = (VNRequest, (any Error)?) -> Void
public class VNObservation: NSObject, @unchecked Sendable { public let confidence: Float = 0 }
public class VNDetectedObjectObservation: VNObservation, @unchecked Sendable { public let boundingBox = CGRect.zero }
public final class VNFaceObservation: VNDetectedObjectObservation, @unchecked Sendable {}
public final class VNRecognizedText: NSObject, @unchecked Sendable {
    public let string = "", confidence: Float = 0
}
public final class VNRecognizedTextObservation: VNDetectedObjectObservation, @unchecked Sendable {
    public func topCandidates(_ count: Int) -> [VNRecognizedText] { [] }
}
public final class VNBarcodeObservation: VNDetectedObjectObservation, @unchecked Sendable {
    public var payloadStringValue: String? { nil }
    public var symbology: VNBarcodeSymbology { .qr }
}
public final class VNClassificationObservation: VNObservation, @unchecked Sendable { public let identifier = "" }
public struct VNBarcodeSymbology: Hashable, Sendable {
    private let name: String
    public static let qr = Self(name: "qr"), ean13 = Self(name: "ean13"), ean8 = Self(name: "ean8")
    public static let code128 = Self(name: "code128"), code39 = Self(name: "code39"), upce = Self(name: "upce")
    public static let pdf417 = Self(name: "pdf417"), aztec = Self(name: "aztec"), code93 = Self(name: "code93")
    public static let dataMatrix = Self(name: "dataMatrix"), itf14 = Self(name: "itf14")
    public static let codabar = Self(name: "codabar"), microQR = Self(name: "microQR"), i2of5 = Self(name: "i2of5")
}

/// Looks for something in a picture. The preview cannot see, so it finds nothing.
/// Apple's is a class whose subclasses narrow the type of `results`, which only Objective-C can.
public protocol VNRequest: AnyObject {}
extension VNRequest {
    public var results: [VNObservation]? { [] }
    public func cancel() {}
}
public class _VNPictureRequest: NSObject, VNRequest, @unchecked Sendable {
    let finished: VNRequestCompletionHandler?
    public init(completionHandler: VNRequestCompletionHandler? = nil) { finished = completionHandler }
}
public final class VNRecognizeTextRequest: _VNPictureRequest, @unchecked Sendable {
    public var results: [VNRecognizedTextObservation]? { [] }
    public var recognitionLevel = VNRequestTextRecognitionLevel.accurate, usesLanguageCorrection = true
    public var recognitionLanguages: [String] = [], automaticallyDetectsLanguage = false
}
public enum VNRequestTextRecognitionLevel: Int, Sendable { case accurate, fast }
public final class VNDetectFaceRectanglesRequest: _VNPictureRequest, @unchecked Sendable {
    public var results: [VNFaceObservation]? { [] }
}
public final class VNDetectBarcodesRequest: _VNPictureRequest, @unchecked Sendable {
    public var results: [VNBarcodeObservation]? { [] }
    public var symbologies: [VNBarcodeSymbology] = []
}
public final class VNClassifyImageRequest: _VNPictureRequest, @unchecked Sendable {
    public var results: [VNClassificationObservation]? { [] }
}
public final class VNImageRequestHandler: NSObject, @unchecked Sendable {
    public init(cgImage: CGImage, orientation: CGImagePropertyOrientation = .up, options: [AnyHashable: Any] = [:]) {}
    public init(ciImage: CIImage, orientation: CGImagePropertyOrientation = .up, options: [AnyHashable: Any] = [:]) {}
    public init(data: Data, options: [AnyHashable: Any] = [:]) {}
    public init(url: URL, options: [AnyHashable: Any] = [:]) {}
    public func perform(_ requests: [VNRequest]) throws {
        Host.warn("Vision finds nothing in pictures in the preview")
        for case let request as _VNPictureRequest in requests { request.finished?(request, nil) }
    }
}
