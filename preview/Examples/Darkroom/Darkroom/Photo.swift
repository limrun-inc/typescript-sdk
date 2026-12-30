import CoreGraphics
import UIKit

/// The photo that is there before anyone chooses one. The app draws it.
enum Photo {
    static let story = """
        The wind had gone and the water lay still. We rowed out until the houses were small, and waited for the sun to \
        touch the hills.
        """

    static let sunset: UIImage = {
        let size = CGSize(width: 360, height: 220)
        return UIGraphicsImageRenderer(size: size).image { renderer in
            let context = renderer.cgContext
            let sky = CGGradient(
                colorsSpace: CGColorSpace(name: CGColorSpace.sRGB),
                colors: [
                    CGColor(red: 0.16, green: 0.2, blue: 0.45, alpha: 1),
                    CGColor(red: 0.96, green: 0.55, blue: 0.4, alpha: 1),
                    CGColor(red: 1, green: 0.85, blue: 0.55, alpha: 1),
                ] as CFArray, locations: [0, 0.7, 1])!
            context.drawLinearGradient(sky, start: .zero, end: CGPoint(x: 0, y: 150), options: [.drawsAfterEndLocation])
            context.setFillColor(CGColor(red: 1, green: 0.95, blue: 0.8, alpha: 1))
            context.fillEllipse(in: CGRect(x: 235, y: 85, width: 44, height: 44))
            hill(in: context, from: 150, peak: 95, at: 90, color: CGColor(red: 0.36, green: 0.27, blue: 0.45, alpha: 1))
            hill(
                in: context, from: 150, peak: 118, at: 290, color: CGColor(red: 0.24, green: 0.2, blue: 0.36, alpha: 1))
            context.setFillColor(CGColor(red: 0.13, green: 0.16, blue: 0.32, alpha: 1))
            context.fill(CGRect(x: 0, y: 150, width: 360, height: 70))
            context.setStrokeColor(CGColor(red: 1, green: 0.8, blue: 0.6, alpha: 0.5))
            context.setLineWidth(3)
            context.setLineCap(.round)
            for (line, width) in [60.0, 44, 30, 16].enumerated() {
                let y = 162 + CGFloat(line) * 13
                context.move(to: CGPoint(x: 257 - width / 2, y: y))
                context.addLine(to: CGPoint(x: 257 + width / 2, y: y))
            }
            context.strokePath()
        }
    }()

    private static func hill(in context: CGContext, from base: CGFloat, peak: CGFloat, at x: CGFloat, color: CGColor) {
        context.setFillColor(color)
        context.move(to: CGPoint(x: x - 170, y: base))
        context.addQuadCurve(to: CGPoint(x: x + 170, y: base), control: CGPoint(x: x, y: 2 * peak - base))
        context.closePath()
        context.fillPath()
    }
}
