import ImageIO
import UIKit
import UniformTypeIdentifiers

/// A picture with a red upper half and a blue lower half.
func halves(_ width: Int, _ height: Int) -> CGImage {
    let context = CGContext(
        data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
        space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    context.setFillColor(CGColor(srgbRed: 1, green: 0, blue: 0, alpha: 1))
    context.fill(CGRect(x: 0, y: height / 2, width: width, height: height - height / 2))
    context.setFillColor(CGColor(srgbRed: 0, green: 0, blue: 1, alpha: 1))
    context.fill(CGRect(x: 0, y: 0, width: width, height: height / 2))
    return context.makeImage()!
}

/// The red, green, blue and alpha of one pixel, counted from the top left.
func pixel(_ image: CGImage, _ x: Int, _ y: Int) -> String {
    var bytes = [UInt8](repeating: 0, count: 4)
    let context = CGContext(
        data: &bytes, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
        space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    context.interpolationQuality = .none
    context.draw(image, in: CGRect(x: -x, y: y + 1 - image.height, width: image.width, height: image.height))
    return bytes.map { "\($0)" }.joined(separator: " ")
}

/// A GIF of a red and a blue frame that shows them for 0.01 and 0.3 seconds, three times.
private let animation = Data(
    base64Encoded: """
        R0lGODlhBAACAPEAAP8AAAAA/wD/AAAAACH/C05FVFNDQVBFMi4wAwEDAAAh+QQAAQAAACwAAAAABAACAAACBQQIECBQACH5BAAe\
        AAAALAAAAAAEAAIAAAIFTJgwYVIAOw==
        """)!

private func file(_ type: UTType, _ images: [(CGImage, [CFString: Any])]) -> Data {
    let data = NSMutableData()
    let destination = CGImageDestinationCreateWithData(data, type.identifier as CFString, images.count, nil)!
    for (image, properties) in images { CGImageDestinationAddImage(destination, image, properties as CFDictionary) }
    record("image.\(type.preferredFilenameExtension ?? "").finished", CGImageDestinationFinalize(destination))
    return data as Data
}
private func size(_ image: CGImage?) -> String { image.map { "\($0.width) × \($0.height)" } ?? "none" }

/// Browsers decode images on the side, so their pixels are only there a moment after they are first asked for.
func recordDecodedPixels() async {
    let source = CGImageSourceCreateWithData(animation as CFData, nil)!
    let frames = [0, 1].compactMap { CGImageSourceCreateImageAtIndex(source, $0, nil) }
    _ = frames.map { pixel($0, 1, 1) }
    try? await Task.sleep(for: .seconds(0.3))
    for (i, frame) in frames.enumerated() { record("image.gif.pixel.\(i)", pixel(frame, 1, 1)) }
}

func recordImageFiles() {
    record("image.top", pixel(halves(8, 6), 2, 1))
    record("image.bottom", pixel(halves(8, 6), 2, 4))

    // Files keep the size, the type and which way is up.
    let jpeg = file(.jpeg, [(halves(200, 100), [kCGImagePropertyOrientation: 6])])
    let source = CGImageSourceCreateWithData(jpeg as CFData, nil)!
    let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any] ?? [:]
    record("image.jpeg.type", CGImageSourceGetType(source).map { $0 as String } ?? "none")
    record("image.jpeg.count", CGImageSourceGetCount(source))
    record("image.jpeg.status", CGImageSourceGetStatus(source).rawValue)
    record("image.jpeg.width", properties[kCGImagePropertyPixelWidth] as? Int ?? 0)
    record("image.jpeg.orientation", properties[kCGImagePropertyOrientation] as? Int ?? 0)
    record("image.jpeg.size", size(CGImageSourceCreateImageAtIndex(source, 0, nil)))
    record("image.jpeg.missing", size(CGImageSourceCreateImageAtIndex(source, 3, nil)))
    let photo = UIImage(data: jpeg)
    record(
        "image.jpeg.points",
        photo.map { "\(Int($0.size.width)) × \(Int($0.size.height)) at \(Int($0.scale))" } ?? "none")
    record("image.jpeg.up", photo?.imageOrientation.rawValue ?? -1)

    // Thumbnails.
    for (width, height, limit) in [(1080, 660, 240), (1000, 333, 100), (100, 50, 400), (300, 7, 20)] {
        let data = file(.png, [(halves(width, height), [:])])
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceThumbnailMaxPixelSize: limit,
        ]
        let source = CGImageSourceCreateWithData(data as CFData, nil)!
        record(
            "image.thumbnail.\(width)x\(height).\(limit)",
            size(CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)))
    }
    let turned: [CFString: Any] = [
        kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceThumbnailMaxPixelSize: 50,
        kCGImageSourceCreateThumbnailWithTransform: true,
    ]
    record("image.thumbnail.turned", size(CGImageSourceCreateThumbnailAtIndex(source, 0, turned as CFDictionary)))

    // Animated files.
    let frames = CGImageSourceCreateWithData(animation as CFData, nil)!
    record("image.gif.count", CGImageSourceGetCount(frames))
    let all = CGImageSourceCopyProperties(frames, nil) as? [CFString: Any]
    let loop = all?[kCGImagePropertyGIFDictionary] as? [CFString: Any]
    record("image.gif.loops", loop?[kCGImagePropertyGIFLoopCount] as? Int ?? -1)
    for i in 0..<2 {
        let properties = CGImageSourceCopyPropertiesAtIndex(frames, i, nil) as? [CFString: Any]
        let own = properties?[kCGImagePropertyGIFDictionary] as? [CFString: Any]
        record("image.gif.delay.\(i)", [own?[kCGImagePropertyGIFDelayTime] as? Double ?? -1])
        record("image.gif.unclamped.\(i)", [own?[kCGImagePropertyGIFUnclampedDelayTime] as? Double ?? -1])
    }

    // What is no image.
    let junk = CGImageSourceCreateWithData(Data("no image".utf8) as CFData, nil)
    record("image.junk.type", junk.flatMap(CGImageSourceGetType).map { $0 as String } ?? "none")
    record("image.junk.image", size(junk.flatMap { CGImageSourceCreateImageAtIndex($0, 0, nil) }))
    record("image.junk.uiimage", UIImage(data: Data("no image".utf8)) == nil)

    // Drawing.
    let format = UIGraphicsImageRendererFormat()
    format.scale = 2
    let drawn = UIGraphicsImageRenderer(size: CGSize(width: 30, height: 20), format: format).image { context in
        UIColor(red: 0, green: 1, blue: 0, alpha: 1).setFill()
        context.fill(CGRect(x: 0, y: 0, width: 15, height: 20))
    }
    record("image.drawn.size", size(drawn.cgImage))
    record("image.drawn.left", pixel(drawn.cgImage!, 4, 4))
    record("image.drawn.right", pixel(drawn.cgImage!, 50, 4))
    record("image.cropped", size(halves(20, 10).cropping(to: CGRect(x: 1.5, y: 1.5, width: 3, height: 3))))
    let generic = CGColor(red: 0.13, green: 0.16, blue: 0.32, alpha: 1)
    record("image.generic.components", generic.components ?? [])
    let filled = UIGraphicsImageRenderer(size: CGSize(width: 2, height: 2), format: format).image { context in
        context.cgContext.setFillColor(generic)
        context.fill(CGRect(x: 0, y: 0, width: 2, height: 2))
    }
    record("image.generic.pixel", pixel(filled.cgImage!, 1, 1))
}
