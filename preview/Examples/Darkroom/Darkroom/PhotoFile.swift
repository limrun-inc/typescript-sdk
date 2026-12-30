import ImageIO
import UIKit
import UniformTypeIdentifiers

/// The photo as a file, read back with ImageIO.
struct PhotoFile {
    var kind = "Unknown", width = 0, height = 0
    var thumbnail: UIImage?

    init(_ photo: UIImage) {
        guard let data = photo.pngData(), let source = CGImageSourceCreateWithData(data as CFData, nil) else { return }
        if let type = CGImageSourceGetType(source) { kind = UTType(type as String)?.preferredFilenameExtension ?? kind }
        if let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any] {
            width = properties[kCGImagePropertyPixelWidth] as? Int ?? 0
            height = properties[kCGImagePropertyPixelHeight] as? Int ?? 0
        }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 240,
        ]
        thumbnail = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary).map { UIImage(cgImage: $0) }
    }

    var details: String {
        let small = thumbnail.map { "\(Int($0.size.width)) × \(Int($0.size.height))" } ?? "none"
        return "\(kind.uppercased()), \(width) × \(height)\nThumbnail: \(small)"
    }
}
