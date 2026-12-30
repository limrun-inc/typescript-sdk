import Foundation

/// A color in sRGB. Alpha is not multiplied in.
package struct RGBA: Hashable, Sendable {
    package var r, g, b, a: Double
    package init(_ r: Double, _ g: Double, _ b: Double, _ a: Double = 1) {
        self.r = r
        self.g = g
        self.b = b
        self.a = a
    }
    package init(hex: UInt32, _ a: Double = 1) {
        self.init(Double(hex >> 16 & 255) / 255, Double(hex >> 8 & 255) / 255, Double(hex & 255) / 255, a)
    }
    package static let clear = RGBA(0, 0, 0, 0), black = RGBA(0, 0, 0), white = RGBA(1, 1, 1)

    /// How light the color looks, from 0 to 1, after the published OKLab color space.
    package var lightness: Double { oklab.0 }

    private var oklab: (Double, Double, Double) {
        func linear(_ v: Double) -> Double { v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
        let (r, g, b) = (linear(r), linear(g), linear(b))
        let l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
        let m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
        let s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
        return (
            0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
        )
    }

    /// The same hue, lighter or darker.
    package func lighter(by amount: Double) -> RGBA {
        let (light, x, y) = oklab
        let new = min(1, max(0, light + amount))
        let l = pow(new + 0.3963377774 * x + 0.2158037573 * y, 3)
        let m = pow(new - 0.1055613458 * x - 0.0638541728 * y, 3)
        let s = pow(new - 0.0894841775 * x - 1.2914855480 * y, 3)
        func encoded(_ v: Double) -> Double {
            let v = min(1, max(0, v))
            return v <= 0.0031308 ? v * 12.92 : 1.055 * pow(v, 1 / 2.4) - 0.055
        }
        return RGBA(
            encoded(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
            encoded(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
            encoded(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s), a)
    }

    package func mix(_ o: RGBA, _ t: Double) -> RGBA {
        RGBA(r + (o.r - r) * t, g + (o.g - g) * t, b + (o.b - b) * t, a + (o.a - a) * t)
    }
    package func faded(_ share: Double) -> RGBA { RGBA(r, g, b, a * share) }
}
