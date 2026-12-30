import CoreImage
import CoreImage.CIFilterBuiltins
import SwiftUI

/// One picture with a filter over it: gray on the left and red on the right.
struct PhotoFiltersView: View {
    private static let picture: CIImage = {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let image = UIGraphicsImageRenderer(size: CGSize(width: 100, height: 100), format: format).image {
            UIColor(white: 0.5, alpha: 1).setFill()
            $0.fill(CGRect(x: 0, y: 0, width: 50, height: 100))
            UIColor(red: 0.8, green: 0.2, blue: 0.2, alpha: 1).setFill()
            $0.fill(CGRect(x: 50, y: 0, width: 50, height: 100))
        }
        return CIImage(image: image)!
    }()
    private func shown(_ filter: CIFilter, _ values: [String: Any] = [:]) -> some View {
        filter.setValue(Self.picture, forKey: kCIInputImageKey)
        for (key, value) in values { filter.setValue(value, forKey: key) }
        let made = CIContext().createCGImage(filter.outputImage!, from: Self.picture.extent)!
        return Image(decorative: made, scale: 1).resizable().interpolation(.none).frame(width: 100, height: 100)
    }
    /// An outline of a line, to fill like any other shape.
    private var ring: Path {
        Path(ellipseIn: CGRect(x: 20, y: 20, width: 60, height: 60)).strokedPath(StrokeStyle(lineWidth: 20))
    }

    var body: some View {
        Grid(horizontalSpacing: 0, verticalSpacing: 0) {
            GridRow {
                shown(.vignette(), [kCIInputIntensityKey: 1.0, kCIInputRadiusKey: 2.0])
                shown(.photoEffectMono())
                shown(.photoEffectTonal())
            }
            GridRow {
                shown(.edges())
                shown(.pixellate(), [kCIInputScaleKey: 60.0, kCIInputCenterKey: CIVector(x: 0, y: 0)])
                ring.fill(.black).frame(width: 100, height: 100)
            }
            Text("Below").containerRelativeFrame(.horizontal) { width, _ in width * 0.5 }.background(.blue)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .ignoresSafeArea()
        .background(.white)
    }
}

#Preview {
    // Previews may return views of different types, as long as they say so.
    if CommandLine.arguments.contains("never") { return Text("Never") }
    return PhotoFiltersView()
}
