public enum CGImageSourceStatus: Int32, Sendable {
    case statusUnexpectedEOF = -5, statusInvalidData, statusUnknownType, statusReadingHeader, statusIncomplete
    case statusComplete
}

/// Reads an image file. Specs/Platform/ImageIO.md has what was measured on iOS.
public final class CGImageSource: @unchecked Sendable {
    fileprivate var data: Data, file: ImageFile?, picture: Picture?
    fileprivate var isFinal: Bool
    fileprivate init(_ data: Data, isFinal: Bool = true) {
        self.data = data
        self.isFinal = isFinal
        read()
    }
    fileprivate func read() {
        file = ImageFile(data)
        picture = file.flatMap { $0.isUsable ? Picture(.file(data), width: $0.width, height: $0.height) : nil }
    }
    fileprivate func image(_ index: Int) -> CGImage? {
        guard let file, let picture, file.frames.indices.contains(index) else { return nil }
        if file.frames.count == 1 { return CGImage(picture, isOpaque: !file.hasAlpha, type: file.type, file: data) }
        return CGImage(
            Picture(.frame(of: picture, index: index), width: file.width, height: file.height),
            isOpaque: !file.hasAlpha, type: file.type)
    }
}

public func CGImageSourceCreateWithData(_ data: CFData, _ options: CFDictionary?) -> CGImageSource? {
    CGImageSource(data as Data)
}
public func CGImageSourceCreateWithURL(_ url: CFURL, _ options: CFDictionary?) -> CGImageSource? {
    (try? Data(contentsOf: url as URL)).map { CGImageSource($0) }
}
public func CGImageSourceCreateWithDataProvider(_ provider: CGDataProvider, _ options: CFDictionary?) -> CGImageSource?
{
    provider.data.map { CGImageSource($0 as Data) }
}
public func CGImageSourceCreateIncremental(_ options: CFDictionary?) -> CGImageSource {
    CGImageSource(Data(), isFinal: false)
}
/// `data` is all that has arrived so far, not only what is new.
public func CGImageSourceUpdateData(_ source: CGImageSource, _ data: CFData, _ isFinal: Bool) {
    source.data = data as Data
    source.isFinal = isFinal
    source.read()
}
public func CGImageSourceUpdateDataProvider(_ source: CGImageSource, _ provider: CGDataProvider, _ isFinal: Bool) {
    if let data = provider.data { CGImageSourceUpdateData(source, data, isFinal) }
}

public func CGImageSourceGetType(_ source: CGImageSource) -> CFString? { source.file.map { $0.type as CFString } }
public func CGImageSourceGetCount(_ source: CGImageSource) -> Int { source.file?.frames.count ?? 0 }
public func CGImageSourceGetPrimaryImageIndex(_ source: CGImageSource) -> Int { 0 }
public func CGImageSourceGetStatus(_ source: CGImageSource) -> CGImageSourceStatus {
    source.file == nil ? .statusInvalidData : source.isFinal ? .statusComplete : .statusIncomplete
}
public func CGImageSourceGetStatusAtIndex(_ source: CGImageSource, _ index: Int) -> CGImageSourceStatus {
    guard let file = source.file else { return source.data.isEmpty ? .statusUnexpectedEOF : .statusUnknownType }
    guard file.frames.indices.contains(index) else { return .statusUnknownType }
    return source.isFinal ? .statusComplete : .statusIncomplete
}
public func CGImageSourceCopyTypeIdentifiers() -> CFArray {
    [
        "public.jpeg", "public.png", "com.compuserve.gif", "org.webmproject.webp", "com.microsoft.bmp", "public.heic",
        "public.heics", "public.heif", "public.avif", "public.avis",
    ] as CFArray
}

public func CGImageSourceCreateImageAtIndex(_ source: CGImageSource, _ index: Int, _ options: CFDictionary?) -> CGImage?
{
    source.image(index)
}

public func CGImageSourceCreateThumbnailAtIndex(
    _ source: CGImageSource, _ index: Int, _ options: CFDictionary?
) -> CGImage? {
    guard let file = source.file, let image = source.image(index) else { return nil }
    let options = options as? [String: Any] ?? [:]
    let limit = (options["kCGImageSourceThumbnailMaxPixelSize"] as? NSNumber)?.doubleValue ?? .infinity
    let isTurned = (options["kCGImageSourceCreateThumbnailWithTransform"] as? NSNumber)?.boolValue ?? false
    let orientation = isTurned ? CGImagePropertyOrientation(rawValue: UInt32(file.orientation ?? 1)) ?? .up : .up
    let (width, height) = thumbnailSize(image.width, image.height, limit)
    if (width, height) == (image.width, image.height) { return image.turned(orientation) }
    let (w, h) = (CGFloat(width), CGFloat(height))
    let shrunk = CGAffineTransform(scaleX: w / CGFloat(image.width), y: h / CGFloat(image.height))
    return image.redrawn(
        width: orientation.isSideways ? height : width, height: orientation.isSideways ? width : height,
        transform: shrunk.concatenating(orientation.transform(width, height)))
}

/// iOS halves a picture up to three times, dropping what is left over, and then scales it. Halves of a pixel go down.
private func thumbnailSize(_ width: Int, _ height: Int, _ limit: Double) -> (Int, Int) {
    let long = max(width, height)
    guard limit >= 1, Double(long) > limit else { return (width, height) }
    var step = 1
    while step < 8, Double(long / (step * 2)) >= limit { step *= 2 }
    let share = limit / Double(long / step)
    func scaled(_ side: Int) -> Int {
        max(1, side == long ? Int(limit) : Int((Double(side / step) * share - 0.5).rounded(.up)))
    }
    return (scaled(width), scaled(height))
}
public func CGImageSourceCopyProperties(_ source: CGImageSource, _ options: CFDictionary?) -> CFDictionary? {
    guard let file = source.file else { return nil }
    var all: [String: Any] = ["FileSize": source.data.count]
    if file.frames.count > 1 || file.type == "com.compuserve.gif", let name = file.animationName {
        var about: [String: Any] = [
            "CanvasPixelWidth": file.width, "CanvasPixelHeight": file.height,
            "FrameInfo": file.frames.map { file.delays($0) },
        ]
        if let count = file.loopCount { about["LoopCount"] = count }
        all[name] = about
    }
    return all as CFDictionary
}

public func CGImageSourceCopyPropertiesAtIndex(
    _ source: CGImageSource, _ index: Int, _ options: CFDictionary?
) -> CFDictionary? {
    guard let file = source.file, file.isUsable, file.frames.indices.contains(index) else { return nil }
    var all: [String: Any] = [
        "PixelWidth": file.width, "PixelHeight": file.height, "Depth": file.depth, "ColorModel": "RGB",
        "ProfileName": "sRGB IEC61966-2.1",
    ]
    if file.hasAlpha { all["HasAlpha"] = true }
    if let orientation = file.orientation { all["Orientation"] = orientation }
    if let (x, y) = file.resolution { (all["DPIWidth"], all["DPIHeight"]) = (x, y) }
    if !file.camera.isEmpty { all["{TIFF}"] = file.camera }
    var exif = file.exif
    if file.type == "public.jpeg" || file.type == "public.png" {
        exif["PixelXDimension"] = exif["PixelXDimension"] ?? file.width
        exif["PixelYDimension"] = exif["PixelYDimension"] ?? file.height
    }
    if !exif.isEmpty { all["{Exif}"] = exif }
    if file.type == "public.jpeg" {
        all["{JFIF}"] = file.isProgressive ? ["IsProgressive": true] : [:] as [String: Any]
    }
    if let name = file.animationName {
        var about: [String: Any] = file.frames.count > 1 || name == "{GIF}" ? file.delays(file.frames[index]) : [:]
        if name == "{PNG}" { about["InterlaceType"] = file.isInterlaced ? 1 : 0 }
        if !about.isEmpty { all[name] = about }
    }
    return all as CFDictionary
}
public func CGImageSourceCopyAuxiliaryDataInfoAtIndex(
    _ source: CGImageSource, _ index: Int, _ type: CFString
) -> CFDictionary? { nil }
public func CGImageSourceRemoveCacheAtIndex(_ source: CGImageSource, _ index: Int) {}

extension ImageFile {
    /// The name of what the format says about animation.
    fileprivate var animationName: String? {
        [
            "com.compuserve.gif": "{GIF}", "public.png": "{PNG}", "org.webmproject.webp": "{WebP}",
            "public.heics": "{HEICS}", "public.avis": "{AVIS}",
        ][type]
    }
    /// Very short delays count as none, for which iOS waits a tenth of a second.
    fileprivate func delays(_ frame: Frame) -> [String: Any] {
        ["UnclampedDelayTime": frame.delay, "DelayTime": frame.delay < 0.02 ? 0.1 : frame.delay]
    }
}
