import CoreImage
import UIKit

/// What Core Image does to a photo.
enum Look: CaseIterable {
    case original, sepia, soft, faded

    var name: String {
        switch self {
        case .original: "Original"
        case .sepia: "Sepia"
        case .soft: "Soft"
        case .faded: "Faded"
        }
    }

    private static let context = CIContext()

    func applied(to photo: UIImage) -> UIImage {
        guard self != .original, let pixels = photo.cgImage else { return photo }
        let input = CIImage(cgImage: pixels)
        let output =
            switch self {
            case .original: input
            case .sepia: input.applyingFilter("CISepiaTone", parameters: [kCIInputIntensityKey: 0.9])
            case .soft: input.clampedToExtent().applyingGaussianBlur(sigma: 12)
            case .faded:
                input.applyingFilter(
                    "CIColorControls",
                    parameters: [kCIInputSaturationKey: 0.35, kCIInputContrastKey: 0.8, kCIInputBrightnessKey: 0.05])
            }
        guard let result = Self.context.createCGImage(output, from: input.extent) else { return photo }
        return UIImage(cgImage: result, scale: photo.scale, orientation: photo.imageOrientation)
    }
}
