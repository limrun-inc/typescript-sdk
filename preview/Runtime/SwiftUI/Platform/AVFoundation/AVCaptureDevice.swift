import Foundation

public struct AVMediaType: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let video = Self(rawValue: "vide"), audio = Self(rawValue: "soun"),
        metadata = Self(rawValue: "meta"), depthData = Self(rawValue: "dpth")
}
public enum AVAuthorizationStatus: Int, Sendable { case notDetermined, restricted, denied, authorized }

public struct AVError: Error, Hashable, Sendable {
    public enum Code: Int, Sendable {
        case unknown = -11800, deviceNotConnected = -11814, mediaServicesWereReset = -11819,
            applicationIsNotAuthorizedToUseDevice = -11852, fileFormatNotRecognized = -11828,
            contentIsNotAuthorized = -11835
    }
    public let code: Code
    public init(_ code: Code) { self.code = code }
}

/// There is no camera and no microphone, as on a device where the person said no to both. So no app gets a device,
/// and none of the types around it has anything to do.
public final class AVCaptureDevice: NSObject, @unchecked Sendable {
    public struct DeviceType: RawRepresentable, Hashable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public static let builtInWideAngleCamera = Self(rawValue: "wide"),
            builtInUltraWideCamera = Self(rawValue: "ultraWide"), builtInTelephotoCamera = Self(rawValue: "telephoto"),
            builtInDualCamera = Self(rawValue: "dual"), builtInDualWideCamera = Self(rawValue: "dualWide"),
            builtInTripleCamera = Self(rawValue: "triple"), builtInTrueDepthCamera = Self(rawValue: "trueDepth"),
            builtInLiDARDepthCamera = Self(rawValue: "lidar"), continuityCamera = Self(rawValue: "continuity"),
            external = Self(rawValue: "external"), microphone = Self(rawValue: "microphone")
    }
    public enum Position: Int, Sendable { case unspecified, back, front }
    public enum FlashMode: Int, Sendable { case off, on, auto }
    public enum TorchMode: Int, Sendable { case off, on, auto }
    public enum FocusMode: Int, Sendable { case locked, autoFocus, continuousAutoFocus }
    public enum ExposureMode: Int, Sendable { case locked, autoExpose, continuousAutoExposure, custom }
    public enum WhiteBalanceMode: Int, Sendable { case locked, autoWhiteBalance, continuousAutoWhiteBalance }

    public static func authorizationStatus(for type: AVMediaType) -> AVAuthorizationStatus { .denied }
    public static func requestAccess(for type: AVMediaType) async -> Bool { none("asked for") }
    public static func requestAccess(for type: AVMediaType, completionHandler f: @escaping @Sendable (Bool) -> Void) {
        let isGiven = none("asked for")
        _later(0) { f(isGiven) }
    }
    private static func none(_ use: String) -> Bool {
        Host.warn("The camera was \(use), and the preview has none. The app gets the answer of a person who said no")
        return false
    }
    public static func `default`(for type: AVMediaType) -> AVCaptureDevice? {
        _ = none("looked for")
        return nil
    }
    public static func `default`(_ type: DeviceType, for media: AVMediaType?, position: Position) -> AVCaptureDevice? {
        `default`(for: media ?? .video)
    }
    public static func devices(for type: AVMediaType) -> [AVCaptureDevice] { [] }

    /// Finds nothing.
    public final class DiscoverySession: NSObject {
        public let devices: [AVCaptureDevice] = []
        public init(deviceTypes: [DeviceType], mediaType: AVMediaType?, position: Position) {}
    }
    /// How far to turn the picture so that it stands upright.
    public final class RotationCoordinator: NSObject {
        public private(set) weak var device: AVCaptureDevice?
        public private(set) weak var previewLayer: CALayer?
        public let videoRotationAngleForHorizonLevelPreview: CGFloat = 90,
            videoRotationAngleForHorizonLevelCapture: CGFloat = 90
        public init(device: AVCaptureDevice, previewLayer: CALayer?) {
            (self.device, self.previewLayer) = (device, previewLayer)
        }
    }

    public final class Format: NSObject {
        public let formatDescription: CMFormatDescription, videoFieldOfView: Float = 0, videoMaxZoomFactor: CGFloat = 1
        init(_ description: CMFormatDescription) { formatDescription = description }
    }
    public var activeFormat: Format { fatalError("The preview has no camera") }
    public let formats: [Format] = [], minimumFocusDistance = -1,
        virtualDeviceSwitchOverVideoZoomFactors: [NSNumber] = []

    private override init() {}
    public let uniqueID = "", localizedName = "", modelID = "", position = Position.unspecified,
        deviceType = DeviceType.builtInWideAngleCamera
    public let hasTorch = false, hasFlash = false, isTorchAvailable = false, isFlashAvailable = false,
        isFocusPointOfInterestSupported = false, isExposurePointOfInterestSupported = false,
        minAvailableVideoZoomFactor: CGFloat = 1, maxAvailableVideoZoomFactor: CGFloat = 1
    public var torchMode = TorchMode.off, focusMode = FocusMode.locked, exposureMode = ExposureMode.locked,
        whiteBalanceMode = WhiteBalanceMode.locked, videoZoomFactor: CGFloat = 1,
        focusPointOfInterest = CGPoint.zero, exposurePointOfInterest = CGPoint.zero,
        isSubjectAreaChangeMonitoringEnabled = false
    public func lockForConfiguration() throws { throw AVError(.deviceNotConnected) }
    public func unlockForConfiguration() {}
    public func hasMediaType(_ type: AVMediaType) -> Bool { false }
    public func isTorchModeSupported(_ mode: TorchMode) -> Bool { false }
    public func setTorchModeOn(level: Float) throws { throw AVError(.deviceNotConnected) }
    public func isFocusModeSupported(_ mode: FocusMode) -> Bool { false }
    public func isExposureModeSupported(_ mode: ExposureMode) -> Bool { false }
    public func isWhiteBalanceModeSupported(_ mode: WhiteBalanceMode) -> Bool { false }
    public func ramp(toVideoZoomFactor factor: CGFloat, withRate rate: Float) {}
}
