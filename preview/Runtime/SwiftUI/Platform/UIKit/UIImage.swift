open class UIImage: NSObject, @unchecked Sendable {
    public enum Orientation: Int, Sendable {
        case up, down, left, right, upMirrored, downMirrored, leftMirrored, rightMirrored
        var stored: CGImagePropertyOrientation {
            switch self {
            case .up: .up
            case .down: .down
            case .left: .left
            case .right: .right
            case .upMirrored: .upMirrored
            case .downMirrored: .downMirrored
            case .leftMirrored: .leftMirrored
            case .rightMirrored: .rightMirrored
            }
        }
        init(_ stored: CGImagePropertyOrientation) {
            self = (0..<8).lazy.compactMap(Self.init).first { $0.stored == stored } ?? .up
        }
    }
    public enum RenderingMode: Int, Sendable { case automatic, alwaysOriginal, alwaysTemplate }
    public enum ResizingMode: Int, Sendable { case tile, stretch }
    public class Configuration: NSObject, @unchecked Sendable {}

    /// How large and how heavy a symbol is.
    public final class SymbolConfiguration: Configuration, @unchecked Sendable {
        var points: CGFloat?, weight: Int?, scale: SymbolScale?, color: UIColor?
        fileprivate init(
            _ points: CGFloat? = nil, _ weight: Int? = nil, _ scale: SymbolScale? = nil, color: UIColor? = nil
        ) {
            (self.points, self.weight, self.scale, self.color) = (points, weight, scale, color)
        }
        public convenience init(pointSize: CGFloat) { self.init(pointSize, nil) }
        public convenience init(pointSize: CGFloat, weight: SymbolWeight) { self.init(pointSize, weight.number) }
        public convenience init(pointSize: CGFloat, weight: SymbolWeight, scale: SymbolScale) {
            self.init(pointSize, weight.number, scale)
        }
        public convenience init(scale: SymbolScale) { self.init(nil, nil, scale) }
        public convenience init(weight: SymbolWeight) { self.init(nil, weight.number) }
        public convenience init(font: UIFont) { self.init(font.pointSize, font.face.weight) }
        public convenience init(font: UIFont, scale: SymbolScale) { self.init(font.pointSize, font.face.weight, scale) }
        public convenience init(textStyle: UIFont.TextStyle) {
            self.init(font: UIFont.preferredFont(forTextStyle: textStyle))
        }
        public convenience init(textStyle: UIFont.TextStyle, scale: SymbolScale) {
            self.init(font: UIFont.preferredFont(forTextStyle: textStyle), scale: scale)
        }
        public convenience init(hierarchicalColor: UIColor) { self.init(color: hierarchicalColor) }
        public convenience init(paletteColors: [UIColor]) { self.init(color: paletteColors.first) }
        public static func preferringMulticolor() -> SymbolConfiguration { SymbolConfiguration() }
        public static func preferringMonochrome() -> SymbolConfiguration { SymbolConfiguration() }
        public func applying(_ other: SymbolConfiguration) -> SymbolConfiguration {
            SymbolConfiguration(
                other.points ?? points, other.weight ?? weight, other.scale ?? scale, color: other.color ?? color)
        }
    }
    public enum SymbolScale: Int, Sendable {
        case `default` = -1
        case unspecified, small, medium, large
        var share: CGFloat { (self == .small ? Image.Scale.small : self == .large ? .large : .medium).k }
    }
    public enum SymbolWeight: Int, Sendable {
        case unspecified, ultraLight, thin, light, regular, medium, semibold, bold, heavy, black
        fileprivate var number: Int? { self == .unspecified ? nil : rawValue * 100 }
    }

    let src: Image.Src
    /// In points, with its orientation taken into account.
    public let size: CGSize, scale: CGFloat, imageOrientation: Orientation
    public let cgImage: CGImage?
    public private(set) var renderingMode = RenderingMode.automatic
    public private(set) var images: [UIImage]?, duration: TimeInterval = 0
    private(set) var tint: UIColor?, symbolWeight = 400

    init(_ src: Image.Src, _ size: CGSize, _ image: CGImage? = nil, scale: CGFloat = 1) {
        self.src = src
        self.size = size
        self.scale = scale
        cgImage = image
        imageOrientation = .up
    }
    private init(copy i: UIImage) {
        (src, size, scale, imageOrientation, cgImage) = (i.src, i.size, i.scale, i.imageOrientation, i.cgImage)
        (renderingMode, images, duration) = (i.renderingMode, i.images, i.duration)
        (tint, symbolWeight) = (i.tint, i.symbolWeight)
    }
    public init(cgImage image: CGImage, scale: CGFloat, orientation: Orientation) {
        let turned = image.turned(orientation.stored)
        cgImage = image
        self.scale = scale
        imageOrientation = orientation
        size = turned.size(scale)
        src = .picture(turned.picture, size)
    }
    public convenience init(cgImage: CGImage) { self.init(cgImage: cgImage, scale: 1, orientation: .up) }
    public convenience init?(data: Data) { self.init(data: data, scale: 1) }
    public convenience init?(data: Data, scale: CGFloat) {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
            let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
        else { return nil }
        let turned = ImageFile(data)?.orientation.flatMap { CGImagePropertyOrientation(rawValue: UInt32($0)) } ?? .up
        self.init(cgImage: image, scale: max(scale, 0.001), orientation: Orientation(turned))
    }
    public convenience init?(contentsOfFile path: String) {
        guard let data = FileManager.default.contents(atPath: path) else { return nil }
        let name = (path as NSString).deletingPathExtension
        self.init(data: data, scale: name.hasSuffix("@3x") ? 3 : name.hasSuffix("@2x") ? 2 : 1)
    }
    public convenience init?(systemName: String) {
        let symbol = Symbol.find(systemName, currentTraits)
        // Symbols are as large as text of the body size.
        self.init(.symbol(systemName), symbol.place(17).size)
    }
    public convenience init?(systemName: String, withConfiguration: Configuration?) {
        let own = withConfiguration as? SymbolConfiguration
        let weight = own?.weight ?? 400
        let symbol = Symbol.find(systemName, currentTraits, weight: weight)
        let place = symbol.place(own?.points ?? 17, scale: own?.scale?.share ?? 1)
        self.init(.symbol(systemName), place.size)
        (tint, symbolWeight) = (own?.color, weight)
    }
    public convenience init?(named name: String) {
        guard let asset = Assets.m.images[name] else { return nil }
        let size = CGSize(width: asset.w, height: asset.h)
        // Pictures in an asset catalog have three pixels for a point.
        let picture = Picture(.address(asset.light), width: Int(asset.w * 3), height: Int(asset.h * 3))
        self.init(.asset(name), size, CGImage(picture), scale: 3)
    }
    public convenience init?(named n: String, in bundle: Bundle?, compatibleWith traits: UITraitCollection?) {
        self.init(named: Assets.name(n, bundle))
    }
    public convenience init?(named n: String, in bundle: Bundle?, with: Configuration?) {
        self.init(named: Assets.name(n, bundle))
    }
    public convenience override init() { self.init(.asset(""), .zero) }

    public static func animatedImage(with images: [UIImage], duration: TimeInterval) -> UIImage? {
        guard let first = images.first else { return nil }
        let made = UIImage(copy: first)
        made.images = images
        made.duration = duration
        return made
    }
    public var isSymbolImage: Bool { if case .symbol = src { true } else { false } }
    public func withRenderingMode(_ mode: RenderingMode) -> UIImage {
        let made = UIImage(copy: self)
        made.renderingMode = mode
        return made
    }
    public func withTintColor(_ color: UIColor, renderingMode: RenderingMode = .automatic) -> UIImage {
        let made = withRenderingMode(renderingMode)
        made.tint = color
        return made
    }
    public func withConfiguration(_ c: Configuration) -> UIImage {
        guard case .symbol(let name) = src else { return self }
        let made = UIImage(systemName: name, withConfiguration: c)!
        (made.renderingMode, made.tint) = (renderingMode, made.tint ?? tint)
        return made
    }
    public func applyingSymbolConfiguration(_ c: SymbolConfiguration) -> UIImage? { withConfiguration(c) }
    public func imageFlippedForRightToLeftLayoutDirection() -> UIImage { self }
    public func withHorizontallyFlippedOrientation() -> UIImage {
        guard let image = cgImage else { return self }
        let flipped: [Orientation: Orientation] = [
            .up: .upMirrored, .upMirrored: .up, .down: .downMirrored, .downMirrored: .down, .left: .rightMirrored,
            .rightMirrored: .left, .right: .leftMirrored, .leftMirrored: .right,
        ]
        return UIImage(cgImage: image, scale: scale, orientation: flipped[imageOrientation]!)
    }

    // MARK: Files

    // Both keep the pixels as they are stored and write down how to turn them.
    public func pngData() -> Data? {
        cgImage?.encoded(
            as: "public.png", orientation: imageOrientation == .up ? nil : Int(imageOrientation.stored.rawValue))
    }
    public func jpegData(compressionQuality: CGFloat) -> Data? {
        guard let image = cgImage, let pixels = image.pixels() else { return nil }
        let turned = imageOrientation == .up ? nil : Int(imageOrientation.stored.rawValue)
        return JPEGEncoder.encode(
            pixels, width: image.width, height: image.height, quality: compressionQuality, orientation: turned)
    }

    // MARK: Other sizes

    public func preparingForDisplay() -> UIImage? { self }
    public func byPreparingForDisplay() async -> UIImage? { self }
    public func prepareForDisplay(completionHandler f: @escaping @Sendable (UIImage?) -> Void) { f(self) }
    /// As large as fits into `size`, which is in points, and with as many pixels for each as before.
    public func preparingThumbnail(of size: CGSize) -> UIImage? {
        guard size.width >= 1, size.height >= 1, let image = cgImage else { return nil }
        let share = min(size.width / self.size.width, size.height / self.size.height)
        let (width, height) = (CGFloat(image.width) * share, CGFloat(image.height) * share)
        let small = image.redrawn(
            width: max(1, Int(width.rounded())), height: max(1, Int(height.rounded())),
            transform: CGAffineTransform(scaleX: share, y: share))
        return UIImage(cgImage: small, scale: scale, orientation: imageOrientation)
    }
    public func byPreparingThumbnail(ofSize size: CGSize) async -> UIImage? { preparingThumbnail(of: size) }
    public func prepareThumbnail(of size: CGSize, completionHandler f: @escaping @Sendable (UIImage?) -> Void) {
        f(preparingThumbnail(of: size))
    }

    // MARK: Drawing

    public func draw(in rect: CGRect) { draw(in: rect, blendMode: .normal, alpha: 1) }
    public func draw(at p: CGPoint) { draw(in: CGRect(origin: p, size: size)) }
    public func draw(at p: CGPoint, blendMode: CGBlendMode, alpha: CGFloat) {
        draw(in: CGRect(origin: p, size: size), blendMode: blendMode, alpha: alpha)
    }
    public func draw(in rect: CGRect, blendMode: CGBlendMode, alpha: CGFloat) {
        guard let context = UIGraphicsGetCurrentContext() else { return }
        guard let picture = cgImage?.turned(imageOrientation.stored).picture else {
            return Host.warn("Symbols cannot be drawn into images yet")
        }
        context.saveGState()
        if alpha != 1 { context.setAlpha(alpha) }
        if blendMode != .normal { context.setBlendMode(blendMode) }
        if let tint {
            context.beginTransparencyLayer(auxiliaryInfo: nil)
            context.drawDown(picture, in: rect)
            context.setBlendMode(.sourceIn)
            context.setFillColor(tint.cgColor)
            context.fill(rect)
            context.endTransparencyLayer()
        } else {
            context.drawDown(picture, in: rect)
        }
        context.restoreGState()
    }

    open override func isEqual(_ other: Any?) -> Bool {
        guard let other = other as? UIImage else { return false }
        return self === other || (src == other.src && cgImage == other.cgImage && size == other.size)
    }
    open override var hash: Int { ObjectIdentifier(cgImage ?? self).hashValue }
}

extension Image {
    public init(uiImage i: UIImage) {
        self.init(src: i.src)
        switch i.renderingMode {
        case .automatic: break
        case .alwaysOriginal: mode = .original
        case .alwaysTemplate: mode = .template
        }
    }
}
