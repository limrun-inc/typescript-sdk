import CoreImage
import CoreImage.CIFilterBuiltins
import UIKit

private func recordFilter(_ name: String, _ filter: CIFilter) {
    let context = CGContext(
        data: nil, width: 4, height: 4, bitsPerComponent: 8, bytesPerRow: 0,
        space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    context.setFillColor(CGColor(srgbRed: 0.8, green: 0.4, blue: 0.2, alpha: 1))
    context.fill(CGRect(x: 0, y: 0, width: 4, height: 4))
    filter.setValue(CIImage(cgImage: context.makeImage()!), forKey: kCIInputImageKey)
    let result = filter.outputImage.flatMap {
        CIContext().createCGImage($0, from: CGRect(x: 0, y: 0, width: 4, height: 4))
    }
    record("filter.\(name)", result.map { pixel($0, 2, 2) } ?? "none")
}

func recordFilters() {
    let controls = CIFilter.colorControls()
    (controls.saturation, controls.brightness, controls.contrast) = (0.5, 0.1, 1.2)
    recordFilter("controls", controls)
    let sepia = CIFilter.sepiaTone()
    sepia.intensity = 1
    recordFilter("sepia", sepia)
    let half = CIFilter.sepiaTone()
    half.intensity = 0.5
    recordFilter("sepia.half", half)
    let exposure = CIFilter.exposureAdjust()
    exposure.ev = 1
    recordFilter("exposure", exposure)
    recordFilter("invert", .colorInvert())
    let gamma = CIFilter.gammaAdjust()
    gamma.power = 2
    recordFilter("gamma", gamma)
    record("filter.unknown", CIFilter(name: "CINoSuchFilter") == nil)

    let blur = CIFilter.gaussianBlur()
    blur.inputImage = CIImage(cgImage: halves(20, 10))
    blur.radius = 4
    let extent = blur.outputImage?.extent ?? .zero
    record("filter.blur.extent", [extent.minX, extent.minY, extent.width, extent.height])
}
