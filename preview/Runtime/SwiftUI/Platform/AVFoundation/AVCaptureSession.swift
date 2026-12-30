import Foundation

open class AVCaptureInput: NSObject {}
/// No app can make one, because it has no device to make it from.
public final class AVCaptureDeviceInput: AVCaptureInput {
    public let device: AVCaptureDevice
    public init(device: AVCaptureDevice) throws { throw AVError(.deviceNotConnected) }
}

public enum AVCaptureVideoOrientation: Int, Sendable {
    case portrait = 1, portraitUpsideDown, landscapeRight, landscapeLeft
}
public final class AVCaptureConnection: NSObject {
    public var isEnabled = true, isVideoMirrored = false, automaticallyAdjustsVideoMirroring = true,
        videoOrientation = AVCaptureVideoOrientation.portrait, videoRotationAngle: CGFloat = 90
    public let isActive = false, isVideoOrientationSupported = false, isVideoMirroringSupported = false
    public func isVideoRotationAngleSupported(_ angle: CGFloat) -> Bool { false }
}

/// Goes on and off as an app says, and nothing comes from it.
open class AVCaptureSession: NSObject, @unchecked Sendable {
    public struct Preset: RawRepresentable, Hashable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public static let photo = Self(rawValue: "photo"), high = Self(rawValue: "high"),
            medium = Self(rawValue: "medium"), low = Self(rawValue: "low"), hd1280x720 = Self(rawValue: "720"),
            hd1920x1080 = Self(rawValue: "1080"), hd4K3840x2160 = Self(rawValue: "2160"),
            inputPriority = Self(rawValue: "input")
    }
    public private(set) var inputs: [AVCaptureInput] = [], outputs: [AVCaptureOutput] = []
    public private(set) var isRunning = false
    public let isInterrupted = false
    open var sessionPreset = Preset.high, automaticallyConfiguresApplicationAudioSession = true
    open func canSetSessionPreset(_ preset: Preset) -> Bool { true }
    open func canAddInput(_ input: AVCaptureInput) -> Bool { !inputs.contains(input) }
    open func canAddOutput(_ output: AVCaptureOutput) -> Bool { !outputs.contains(output) }
    open func addInput(_ input: AVCaptureInput) { inputs.append(input) }
    open func addOutput(_ output: AVCaptureOutput) { outputs.append(output) }
    open func removeInput(_ input: AVCaptureInput) { inputs.removeAll { $0 === input } }
    open func removeOutput(_ output: AVCaptureOutput) { outputs.removeAll { $0 === output } }
    open func beginConfiguration() {}
    open func commitConfiguration() {}
    open func startRunning() { isRunning = true }
    open func stopRunning() { isRunning = false }
}

/// Stays empty, so what is behind it shows.
open class AVCaptureVideoPreviewLayer: CALayer {
    open var session: AVCaptureSession?, videoGravity = AVLayerVideoGravity.resizeAspect
    public let connection: AVCaptureConnection? = nil
    public convenience init(session: AVCaptureSession) {
        self.init()
        self.session = session
    }
    open func captureDevicePointConverted(fromLayerPoint point: CGPoint) -> CGPoint { point }
    open func layerRectConverted(fromMetadataOutputRect rect: CGRect) -> CGRect { rect }
    open func metadataOutputRectConverted(fromLayerRect rect: CGRect) -> CGRect { rect }
    open func transformedMetadataObject(for object: AVMetadataObject) -> AVMetadataObject? { object }
}

// MARK: Outputs

open class AVCaptureOutput: NSObject {
    public let connections: [AVCaptureConnection] = []
    open func connection(with type: AVMediaType) -> AVCaptureConnection? { nil }
}

open class AVMetadataObject: NSObject {
    public struct ObjectType: RawRepresentable, Hashable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public static let qr = Self(rawValue: "org.iso.QRCode"), microQR = Self(rawValue: "MicroQR"),
            ean8 = Self(rawValue: "org.gs1.EAN-8"), ean13 = Self(rawValue: "org.gs1.EAN-13"),
            upce = Self(rawValue: "org.gs1.UPC-E"), code39 = Self(rawValue: "org.iso.Code39"),
            code39Mod43 = Self(rawValue: "org.iso.Code39Mod43"), code93 = Self(rawValue: "Code93"),
            code128 = Self(rawValue: "org.iso.Code128"), pdf417 = Self(rawValue: "org.iso.PDF417"),
            aztec = Self(rawValue: "org.iso.Aztec"), interleaved2of5 = Self(rawValue: "org.ansi.Interleaved2of5"),
            itf14 = Self(rawValue: "org.gs1.ITF14"), dataMatrix = Self(rawValue: "org.iso.DataMatrix"),
            codabar = Self(rawValue: "Codabar"), gs1DataBar = Self(rawValue: "org.gs1.GS1DataBar"),
            face = Self(rawValue: "face")
    }
    public let type: ObjectType, bounds: CGRect
    init(_ type: ObjectType) { (self.type, bounds) = (type, .zero) }
}
public final class AVMetadataMachineReadableCodeObject: AVMetadataObject {
    public let stringValue: String? = nil, corners: [CGPoint] = []
}
public protocol AVCaptureMetadataOutputObjectsDelegate: NSObjectProtocol {
    func metadataOutput(
        _ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection)
}
extension AVCaptureMetadataOutputObjectsDelegate {
    public func metadataOutput(
        _ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection
    ) {}
}
public final class AVCaptureMetadataOutput: AVCaptureOutput {
    public private(set) weak var metadataObjectsDelegate: (any AVCaptureMetadataOutputObjectsDelegate)?
    public private(set) var metadataObjectsCallbackQueue: DispatchQueue?
    public let availableMetadataObjectTypes: [AVMetadataObject.ObjectType] = []
    public var metadataObjectTypes: [AVMetadataObject.ObjectType]! = [],
        rectOfInterest = CGRect(
            x: 0, y: 0, width: 1, height: 1)
    public func setMetadataObjectsDelegate(
        _ delegate: (any AVCaptureMetadataOutputObjectsDelegate)?, queue: DispatchQueue?
    ) { (metadataObjectsDelegate, metadataObjectsCallbackQueue) = (delegate, queue) }
}

public struct AVVideoCodecType: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let hevc = Self(rawValue: "hvc1"), h264 = Self(rawValue: "avc1"), jpeg = Self(rawValue: "jpeg")
}
public class AVCapturePhotoSettings: NSObject {
    public enum QualityPrioritization: Int, Sendable { case speed = 1, balanced, quality }
    public let uniqueID: Int64 = 0, format: [String: Any]?
    public var flashMode = AVCaptureDevice.FlashMode.off, isHighResolutionPhotoEnabled = false,
        photoQualityPrioritization = QualityPrioritization.balanced
    public override init() { format = nil }
    public init(format: [String: Any]?) { self.format = format }
}
public final class AVCaptureResolvedPhotoSettings: NSObject { public let uniqueID: Int64 = 0 }
public final class AVCapturePhoto: NSObject {
    public func fileDataRepresentation() -> Data? { nil }
    public func cgImageRepresentation() -> CGImage? { nil }
}
public protocol AVCapturePhotoCaptureDelegate: NSObjectProtocol {
    func photoOutput(
        _ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: (any Error)?)
    func photoOutput(
        _ output: AVCapturePhotoOutput, willCapturePhotoFor resolvedSettings: AVCaptureResolvedPhotoSettings)
    func photoOutput(
        _ output: AVCapturePhotoOutput, didFinishCaptureFor resolvedSettings: AVCaptureResolvedPhotoSettings,
        error: (any Error)?)
}
extension AVCapturePhotoCaptureDelegate {
    public func photoOutput(
        _ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: (any Error)?
    ) {}
    public func photoOutput(
        _ output: AVCapturePhotoOutput, willCapturePhotoFor resolvedSettings: AVCaptureResolvedPhotoSettings
    ) {}
    public func photoOutput(
        _ output: AVCapturePhotoOutput, didFinishCaptureFor resolvedSettings: AVCaptureResolvedPhotoSettings,
        error: (any Error)?
    ) {}
}
/// Every photo fails, because there is no camera.
public final class AVCapturePhotoOutput: AVCaptureOutput {
    public var isHighResolutionCaptureEnabled = false,
        maxPhotoQualityPrioritization = AVCapturePhotoSettings.QualityPrioritization.balanced
    public let supportedFlashModes: [AVCaptureDevice.FlashMode] = [], availablePhotoCodecTypes: [AVVideoCodecType] = []
    public func capturePhoto(with settings: AVCapturePhotoSettings, delegate: any AVCapturePhotoCaptureDelegate) {
        _later(0) {
            let error = AVError(.deviceNotConnected)
            delegate.photoOutput(self, didFinishProcessingPhoto: AVCapturePhoto(), error: error)
            delegate.photoOutput(self, didFinishCaptureFor: AVCaptureResolvedPhotoSettings(), error: error)
        }
    }
}

public final class CMSampleBuffer: Sendable {}
public protocol AVCaptureVideoDataOutputSampleBufferDelegate: NSObjectProtocol {
    func captureOutput(
        _ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection)
}
public final class AVCaptureVideoDataOutput: AVCaptureOutput {
    public var videoSettings: [String: Any]! = [:], alwaysDiscardsLateVideoFrames = true
    public private(set) weak var sampleBufferDelegate: (any AVCaptureVideoDataOutputSampleBufferDelegate)?
    public func setSampleBufferDelegate(
        _ delegate: (any AVCaptureVideoDataOutputSampleBufferDelegate)?, queue: DispatchQueue?
    ) { sampleBufferDelegate = delegate }
}
