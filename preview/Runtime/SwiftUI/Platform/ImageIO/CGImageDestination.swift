/// Writes an image file: a PNG or a JPEG with one picture.
public final class CGImageDestination: @unchecked Sendable {
    fileprivate let type: String, save: (Data) -> Bool
    fileprivate var images: [(CGImage, [String: Any])] = [], shared: [String: Any] = [:]
    fileprivate init(_ type: String, _ save: @escaping (Data) -> Bool) {
        self.type = type
        self.save = save
    }
}
private let writable = ["public.jpeg", "public.png"]

public func CGImageDestinationCopyTypeIdentifiers() -> CFArray { writable as CFArray }

public func CGImageDestinationCreateWithData(
    _ data: CFMutableData, _ type: CFString, _ count: Int, _ options: CFDictionary?
) -> CGImageDestination? {
    guard writable.contains(type as String) else {
        Host.warn("Images can be saved as PNG and JPEG only, not as \(type)")
        return nil
    }
    return CGImageDestination(type as String) {
        data.append($0)
        return true
    }
}
public func CGImageDestinationCreateWithURL(
    _ url: CFURL, _ type: CFString, _ count: Int, _ options: CFDictionary?
) -> CGImageDestination? {
    guard writable.contains(type as String) else { return nil }
    return CGImageDestination(type as String) { (try? $0.write(to: url as URL)) != nil }
}
public func CGImageDestinationSetProperties(_ destination: CGImageDestination, _ properties: CFDictionary?) {
    destination.shared = properties as? [String: Any] ?? [:]
}
public func CGImageDestinationAddImage(_ destination: CGImageDestination, _ image: CGImage, _ properties: CFDictionary?)
{
    destination.images.append((image, properties as? [String: Any] ?? [:]))
}
public func CGImageDestinationAddImageFromSource(
    _ destination: CGImageDestination, _ source: CGImageSource, _ index: Int, _ properties: CFDictionary?
) {
    if let image = CGImageSourceCreateImageAtIndex(source, index, nil) {
        CGImageDestinationAddImage(destination, image, properties)
    }
}
public func CGImageDestinationFinalize(_ destination: CGImageDestination) -> Bool {
    guard let (image, own) = destination.images.first else { return false }
    let properties = destination.shared.merging(own) { $1 }
    let quality = (properties["kCGImageDestinationLossyCompressionQuality"] as? NSNumber)?.doubleValue
    let orientation = (properties["Orientation"] as? NSNumber)?.intValue
    let data = image.encoded(as: destination.type, quality: quality, orientation: orientation)
    return data.map(destination.save) ?? false
}

extension CGImage {
    func encoded(as type: String, quality: Double? = nil, orientation: Int? = nil) -> Data? {
        // The file it came from is better than anything made from its pixels.
        if let file, utType as String? == type, orientation == nil { return file }
        guard let pixels = pixels() else { return nil }
        return type == "public.png"
            ? PNGEncoder.encode(pixels, width: width, height: height, orientation: orientation)
            : JPEGEncoder.encode(
                pixels, width: width, height: height, quality: quality ?? 0.75, orientation: orientation)
    }
}
