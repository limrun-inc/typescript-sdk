import Foundation

/// Reads codes and text with the camera. The preview has none, so it is not supported here, which apps check first.
@MainActor open class DataScannerViewController: UIViewController {
    public nonisolated static let isSupported = false, isAvailable = false
    public enum ScanningUnavailable: Error, Sendable { case unsupported, cameraRestricted }
    public enum QualityLevel: Sendable { case balanced, fast, accurate }
    public enum TextContentType: Sendable {
        case URL, dateTimeDuration, emailAddress, flightNumber, fullStreetAddress, shipmentTrackingNumber,
            telephoneNumber, currency
    }
    public struct RecognizedDataType: Hashable, Sendable {
        public static func barcode(symbologies: [VNBarcodeSymbology] = []) -> Self { Self() }
        public static func text(languages: [String] = [], textContentType: TextContentType? = nil) -> Self { Self() }
    }
    public let recognizedDataTypes: Set<RecognizedDataType>, qualityLevel: QualityLevel,
        recognizesMultipleItems: Bool, isScanning = false
    public weak var delegate: (any DataScannerViewControllerDelegate)?
    public var regionOfInterest: CGRect?
    public let overlayContainerView = UIView()
    public init(
        recognizedDataTypes: Set<RecognizedDataType>, qualityLevel: QualityLevel = .balanced,
        recognizesMultipleItems: Bool = false, isHighFrameRateTrackingEnabled: Bool = true,
        isPinchToZoomEnabled: Bool = true, isGuidanceEnabled: Bool = true, isHighlightingEnabled: Bool = false
    ) {
        (self.recognizedDataTypes, self.qualityLevel) = (recognizedDataTypes, qualityLevel)
        self.recognizesMultipleItems = recognizesMultipleItems
        super.init(nibName: nil, bundle: nil)
    }
    public required init?(coder: NSCoder) { nil }
    open func startScanning() throws { throw ScanningUnavailable.unsupported }
    open func stopScanning() {}
    open func capturePhoto() async throws -> UIImage { throw ScanningUnavailable.unsupported }
}

public enum RecognizedItem: Identifiable, Sendable {
    public struct Barcode: Identifiable, Sendable {
        public let id: UUID, payloadStringValue: String?
    }
    public struct Text: Identifiable, Sendable {
        public let id: UUID, transcript: String
    }
    case text(Text), barcode(Barcode)
    public var id: UUID {
        switch self {
        case .text(let text): text.id
        case .barcode(let code): code.id
        }
    }
}

@MainActor public protocol DataScannerViewControllerDelegate: AnyObject {
    func dataScanner(_ scanner: DataScannerViewController, didTapOn item: RecognizedItem)
    func dataScanner(
        _ scanner: DataScannerViewController, didAdd added: [RecognizedItem], allItems: [RecognizedItem])
    func dataScanner(
        _ scanner: DataScannerViewController, didUpdate updated: [RecognizedItem], allItems: [RecognizedItem])
    func dataScanner(
        _ scanner: DataScannerViewController, didRemove removed: [RecognizedItem], allItems: [RecognizedItem])
    func dataScanner(
        _ scanner: DataScannerViewController,
        becameUnavailableWithError error: DataScannerViewController.ScanningUnavailable)
}
extension DataScannerViewControllerDelegate {
    public func dataScanner(_ scanner: DataScannerViewController, didTapOn item: RecognizedItem) {}
    public func dataScanner(
        _ scanner: DataScannerViewController, didAdd added: [RecognizedItem], allItems: [RecognizedItem]
    ) {}
    public func dataScanner(
        _ scanner: DataScannerViewController, didUpdate updated: [RecognizedItem], allItems: [RecognizedItem]
    ) {}
    public func dataScanner(
        _ scanner: DataScannerViewController, didRemove removed: [RecognizedItem], allItems: [RecognizedItem]
    ) {}
    public func dataScanner(
        _ scanner: DataScannerViewController,
        becameUnavailableWithError error: DataScannerViewController.ScanningUnavailable
    ) {}
}
