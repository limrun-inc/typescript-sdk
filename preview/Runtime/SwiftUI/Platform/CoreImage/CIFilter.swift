public let kCIInputImageKey = "inputImage"
public let kCIInputBackgroundImageKey = "inputBackgroundImage"
public let kCIInputRadiusKey = "inputRadius"
public let kCIInputIntensityKey = "inputIntensity"
public let kCIInputColorKey = "inputColor"
public let kCIInputBrightnessKey = "inputBrightness"
public let kCIInputContrastKey = "inputContrast"
public let kCIInputSaturationKey = "inputSaturation"
public let kCIInputEVKey = "inputEV"
public let kCIInputScaleKey = "inputScale"
public let kCIInputCenterKey = "inputCenter"
public let kCIInputAngleKey = "inputAngle"
public let kCIOutputImageKey = "outputImage"

/// A change of an image, found by its name. The rules are in Specs/Platform/CoreImage.md.
public class CIFilter: NSObject, @unchecked Sendable {
    private static let known: [String: [String: Any]] = [
        "CIGaussianBlur": [kCIInputRadiusKey: 10.0],
        "CISepiaTone": [kCIInputIntensityKey: 1.0],
        "CIColorControls": [kCIInputSaturationKey: 1.0, kCIInputBrightnessKey: 0.0, kCIInputContrastKey: 1.0],
        "CIExposureAdjust": [kCIInputEVKey: 0.0],
        "CIGammaAdjust": ["inputPower": 1.0],
        "CIColorInvert": [:],
        "CIEdges": [kCIInputIntensityKey: 1.0],
        "CIVignette": [kCIInputIntensityKey: 0.0, kCIInputRadiusKey: 1.0],
        "CIUnsharpMask": [kCIInputIntensityKey: 0.5, kCIInputRadiusKey: 2.5],
        "CIPixellate": [kCIInputScaleKey: 8.0, kCIInputCenterKey: CIVector(x: 150, y: 150)],
        "CICrystallize": [kCIInputRadiusKey: 20.0, kCIInputCenterKey: CIVector(x: 150, y: 150)],
        "CIPhotoEffectMono": [:], "CIPhotoEffectNoir": [:], "CIPhotoEffectTonal": [:],
        "CIConstantColorGenerator": [kCIInputColorKey: CIColor.red],
        "CIQRCodeGenerator": ["inputCorrectionLevel": "M"],
        "CISourceOverCompositing": [:], "CISourceAtopCompositing": [:], "CISourceInCompositing": [:],
    ]
    public let name: String
    private var values: [String: Any]
    fileprivate init(_ name: String, _ values: [String: Any]) { (self.name, self.values) = (name, values) }
    public convenience init?(name: String) {
        guard let start = Self.known[name] else {
            Host.warn("The filter \(name) is not supported yet")
            return nil
        }
        self.init(name, start)
    }
    public convenience init?(name: String, parameters: [String: Any]?) {
        self.init(name: name)
        for (key, value) in parameters ?? [:] { values[key] = value }
    }
    public class func filterNames(inCategory: String?) -> [String] { known.keys.sorted() }
    public var inputKeys: [String] { Array(Set(values.keys).union([kCIInputImageKey])).sorted() }
    public func setDefaults() { for (key, value) in Self.known[name] ?? [:] { values[key] = value } }
    public func setValue(_ value: Any?, forKey key: String) { values[key] = value }
    public func value(forKey key: String) -> Any? { key == kCIOutputImageKey ? outputImage : values[key] }
    public override func copy() -> Any { CIFilter(name, values) }

    func number(_ key: String) -> Float {
        switch values[key] {
        case let n as Double: Float(n)
        case let n as CGFloat: Float(n)
        case let n as Float: n
        case let n as Int: Float(n)
        case let n as NSNumber: n.floatValue
        default: 0
        }
    }

    /// What sepia makes of 18 grays from black to white, measured on iOS.
    private static let sepia: [SIMD3<Float>] = [
        (0, 0, 0), (32, 9, 0), (52, 24, 0), (69, 38, 3), (84, 53, 9), (100, 67, 18), (114, 82, 29), (128, 96, 41),
        (142, 111, 55), (156, 127, 70), (169, 142, 87), (182, 158, 105), (194, 174, 125), (207, 190, 146),
        (219, 206, 169), (231, 222, 193), (243, 238, 219), (255, 254, 246),
    ].map { SIMD3(Light.table[$0.0], Light.table[$0.1], Light.table[$0.2]) }

    /// What the photo effects make of 18 grays from black to white, measured on macOS.
    private static let mono: [Float] = [
        2, 11, 24, 38, 53, 69, 85, 103, 120, 138, 155, 174, 191, 207, 221, 234, 245, 253,
    ]
    private static let noir: [Float] = [
        0, 5, 13, 23, 36, 52, 69, 89, 108, 130, 150, 171, 188, 205, 220, 232, 243, 254,
    ]
    private static let tonal: [Float] = [
        24, 37, 52, 68, 84, 100, 116, 132, 148, 163, 176, 188, 199, 208, 218, 225, 231, 235,
    ]

    public var outputImage: CIImage? {
        if name == "CIConstantColorGenerator" {
            return (values[kCIInputColorKey] as? CIColor).map(CIImage.init(color:))
        }
        if name == "CIQRCodeGenerator" { return code }
        guard let image = values[kCIInputImageKey] as? CIImage else { return nil }
        func gray(_ c: SIMD3<Float>) -> Float { 0.2126 * c.x + 0.7152 * c.y + 0.0722 * c.z }
        /// The gray that screens show for a color, with a share for each of its parts.
        func shown(_ shares: SIMD3<Float>) -> (SIMD3<Float>) -> Float {
            return { c in
                let c = shares * SIMD3(Float(Light.screen(c.x)), Float(Light.screen(c.y)), Float(Light.screen(c.z)))
                return c.x + c.y + c.z
            }
        }
        switch name {
        case "CIEdges": return image.edges(number(kCIInputIntensityKey))
        case "CIVignette": return image.vignette(number(kCIInputIntensityKey), number(kCIInputRadiusKey))
        case "CIUnsharpMask":
            let soft = image.clampedToExtent().applyingGaussianBlur(sigma: Double(number(kCIInputRadiusKey)))
            return image.sharpened(number(kCIInputIntensityKey), against: soft.cropped(to: image.core))
        case "CIPixellate": return image.pixellated(CGFloat(number(kCIInputScaleKey)), center)
        case "CICrystallize": return image.crystallized(CGFloat(number(kCIInputRadiusKey)))
        case "CIPhotoEffectMono": return image.toned(Self.mono) { Float(Light.screen(gray($0))) }
        case "CIPhotoEffectNoir": return image.toned(Self.noir, shown(SIMD3(0.7, 0.25, 0.05)))
        case "CIPhotoEffectTonal": return image.toned(Self.tonal, shown(SIMD3(0.3, 0.6, 0.1)))
        case "CIGaussianBlur":
            let radius = CGFloat(number(kCIInputRadiusKey))
            guard radius > 0, image.cgImage != nil else { return image }
            let area = image.core.insetBy(dx: -(radius * 3).rounded(.up), dy: -(radius * 3).rounded(.up))
            let start = image.isClamped ? image.spread(over: area) : image
            let context = CGContext(size: area.size, scale: 1)
            let place = CGRect(
                x: start.core.minX - area.minX, y: area.maxY - start.core.maxY, width: start.core.width,
                height: start.core.height)
            context.drawBlurred(start.cgImage!.picture, in: place, radius: radius)
            let blurred = CIImage(.image(CGImage(context.picture())), area)
            return image.isClamped ? blurred.cropped(to: image.core).clampedToExtent() : blurred
        case "CISepiaTone":
            let share = number(kCIInputIntensityKey)
            return image.mapped { c in
                let at = Float(Light.screen(gray(c))) * 17
                let step = min(16, Int(at))
                let tone = Self.sepia[step] + (Self.sepia[step + 1] - Self.sepia[step]) * (at - Float(step))
                return c + (tone - c) * share
            }
        case "CIColorControls":
            let (saturation, brightness, contrast) = (
                number(kCIInputSaturationKey), number(kCIInputBrightnessKey), number(kCIInputContrastKey)
            )
            return image.mapped { c in
                let g = SIMD3<Float>(repeating: gray(c))
                return (g + (c - g) * saturation - 0.5) * contrast + 0.5 + brightness
            }
        case "CIExposureAdjust":
            let times = pow(2, number(kCIInputEVKey))
            return image.mapped { $0 * times }
        case "CIGammaAdjust":
            let power = number("inputPower")
            return image.mapped { SIMD3(pow($0.x, power), pow($0.y, power), pow($0.z, power)) }
        case "CIColorInvert": return image.mapped { 1 - $0 }
        default:
            guard let back = values[kCIInputBackgroundImageKey] as? CIImage else { return image }
            if name == "CISourceOverCompositing" { return image.composited(over: back) }
            return CIImage.drawing(
                [back, image], in: back.extent, blend: name == "CISourceInCompositing" ? .sourceIn : .sourceAtop)
        }
    }

    /// A code with one point for each square, and a white edge of one more.
    private var code: CIImage? {
        let levels = ["L": QRCode.Level.l, "M": .m, "Q": .q, "H": .h]
        guard let text = values["inputMessage"] as? Data, let level = values["inputCorrectionLevel"] as? String,
            let code = QRCode([UInt8](text), levels[level] ?? .m)
        else { return nil }
        let size = CGSize(width: code.size + 2, height: code.size + 2)
        let context = CGContext(size: size, scale: 1)
        context.setFillColor(UIColor.white.cgColor)
        context.fill(CGRect(origin: .zero, size: size))
        context.setFillColor(UIColor.black.cgColor)
        for y in 0..<code.size {
            for x in 0..<code.size where code[x, y] { context.fill(CGRect(x: x + 1, y: y + 1, width: 1, height: 1)) }
        }
        return CIImage(cgImage: CGImage(context.picture()))
    }
}
