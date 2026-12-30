/// The filters with a type of their own, from CIFilterBuiltins.
public protocol CIFilterProtocol { var outputImage: CIImage? { get } }
public protocol CIImageInput: CIFilterProtocol { var inputImage: CIImage? { get set } }
public protocol CIGaussianBlur: CIImageInput { var radius: Float { get set } }
public protocol CISepiaTone: CIImageInput { var intensity: Float { get set } }
public protocol CIColorControls: CIImageInput {
    var saturation: Float { get set }
    var brightness: Float { get set }
    var contrast: Float { get set }
}
public protocol CIExposureAdjust: CIImageInput { var ev: Float { get set } }
public protocol CIGammaAdjust: CIImageInput { var power: Float { get set } }
public protocol CIColorInvert: CIImageInput {}
public protocol CIEdges: CIImageInput { var intensity: Float { get set } }
public protocol CIVignette: CIImageInput {
    var intensity: Float { get set }
    var radius: Float { get set }
}
public protocol CIUnsharpMask: CIImageInput {
    var intensity: Float { get set }
    var radius: Float { get set }
}
public protocol CIPixellate: CIImageInput {
    var center: CGPoint { get set }
    var scale: Float { get set }
}
public protocol CICrystallize: CIImageInput {
    var center: CGPoint { get set }
    var radius: Float { get set }
}
public protocol CIPhotoEffect: CIImageInput {}
public protocol CICompositeOperation: CIImageInput { var backgroundImage: CIImage? { get set } }
public protocol CIQRCodeGenerator: CIFilterProtocol {
    var message: Data { get set }
    var correctionLevel: String { get set }
}

extension CIFilter: CIGaussianBlur, CISepiaTone, CIColorControls, CIExposureAdjust, CIGammaAdjust, CIColorInvert,
    CICompositeOperation, CIQRCodeGenerator, CIEdges, CIVignette, CIUnsharpMask, CIPixellate, CICrystallize,
    CIPhotoEffect
{
    private static func made(_ name: String) -> CIFilter { CIFilter(name: name)! }
    public class func gaussianBlur() -> any CIFilter & CIGaussianBlur { made("CIGaussianBlur") }
    public class func sepiaTone() -> any CIFilter & CISepiaTone { made("CISepiaTone") }
    public class func colorControls() -> any CIFilter & CIColorControls { made("CIColorControls") }
    public class func exposureAdjust() -> any CIFilter & CIExposureAdjust { made("CIExposureAdjust") }
    public class func gammaAdjust() -> any CIFilter & CIGammaAdjust { made("CIGammaAdjust") }
    public class func colorInvert() -> any CIFilter & CIColorInvert { made("CIColorInvert") }
    public class func edges() -> any CIFilter & CIEdges { made("CIEdges") }
    public class func vignette() -> any CIFilter & CIVignette { made("CIVignette") }
    public class func unsharpMask() -> any CIFilter & CIUnsharpMask { made("CIUnsharpMask") }
    public class func pixellate() -> any CIFilter & CIPixellate { made("CIPixellate") }
    public class func crystallize() -> any CIFilter & CICrystallize { made("CICrystallize") }
    public class func photoEffectMono() -> any CIFilter & CIPhotoEffect { made("CIPhotoEffectMono") }
    public class func photoEffectNoir() -> any CIFilter & CIPhotoEffect { made("CIPhotoEffectNoir") }
    public class func photoEffectTonal() -> any CIFilter & CIPhotoEffect { made("CIPhotoEffectTonal") }
    public class func qrCodeGenerator() -> any CIFilter & CIQRCodeGenerator { made("CIQRCodeGenerator") }
    public class func sourceOverCompositing() -> any CIFilter & CICompositeOperation { made("CISourceOverCompositing") }
    public class func sourceAtopCompositing() -> any CIFilter & CICompositeOperation { made("CISourceAtopCompositing") }
    public class func sourceInCompositing() -> any CIFilter & CICompositeOperation { made("CISourceInCompositing") }

    public var message: Data {
        get { value(forKey: "inputMessage") as? Data ?? Data() }
        set { setValue(newValue, forKey: "inputMessage") }
    }
    public var correctionLevel: String {
        get { value(forKey: "inputCorrectionLevel") as? String ?? "M" }
        set { setValue(newValue, forKey: "inputCorrectionLevel") }
    }
    public var inputImage: CIImage? {
        get { value(forKey: kCIInputImageKey) as? CIImage }
        set { setValue(newValue, forKey: kCIInputImageKey) }
    }
    public var backgroundImage: CIImage? {
        get { value(forKey: kCIInputBackgroundImageKey) as? CIImage }
        set { setValue(newValue, forKey: kCIInputBackgroundImageKey) }
    }
    public var radius: Float {
        get { number(kCIInputRadiusKey) }
        set { setValue(newValue, forKey: kCIInputRadiusKey) }
    }
    public var intensity: Float {
        get { number(kCIInputIntensityKey) }
        set { setValue(newValue, forKey: kCIInputIntensityKey) }
    }
    public var center: CGPoint {
        get { (value(forKey: kCIInputCenterKey) as? CIVector).map { CGPoint(x: $0.x, y: $0.y) } ?? .zero }
        set { setValue(CIVector(x: newValue.x, y: newValue.y), forKey: kCIInputCenterKey) }
    }
    public var scale: Float {
        get { number(kCIInputScaleKey) }
        set { setValue(newValue, forKey: kCIInputScaleKey) }
    }
    public var saturation: Float {
        get { number(kCIInputSaturationKey) }
        set { setValue(newValue, forKey: kCIInputSaturationKey) }
    }
    public var brightness: Float {
        get { number(kCIInputBrightnessKey) }
        set { setValue(newValue, forKey: kCIInputBrightnessKey) }
    }
    public var contrast: Float {
        get { number(kCIInputContrastKey) }
        set { setValue(newValue, forKey: kCIInputContrastKey) }
    }
    public var ev: Float {
        get { number(kCIInputEVKey) }
        set { setValue(newValue, forKey: kCIInputEVKey) }
    }
    public var power: Float {
        get { number("inputPower") }
        set { setValue(newValue, forKey: "inputPower") }
    }
}
