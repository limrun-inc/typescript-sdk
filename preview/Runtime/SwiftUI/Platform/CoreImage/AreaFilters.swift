// Filters whose pixels depend on where they are or on their neighbors. The rules are in Specs/Platform/CoreImage.md.

extension CIImage {
    /// Makes new pixels out of the old ones. Rows count from the top.
    fileprivate func redrawn(_ change: (inout [UInt8], _ width: Int, _ height: Int) -> Void) -> CIImage {
        guard let image = cgImage else { return self }
        guard var pixels = image.pixels() else {
            Host.warn("The filter was left out, because the browser had not decoded the image yet")
            return self
        }
        change(&pixels, image.width, image.height)
        return CIImage(
            .image(CGImage(Picture(.pixels(pixels), width: image.width, height: image.height))), core,
            isClamped: isClamped)
    }

    /// Bright where a color changes, black elsewhere. Beyond the image everything is black.
    func edges(_ intensity: Float) -> CIImage {
        redrawn { pixels, width, height in
            let old = pixels
            for y in 0..<height {
                for x in 0..<width {
                    let i = (y * width + x) * 4
                    for c in 0..<3 {
                        func light(_ dx: Int, _ dy: Int) -> Float {
                            guard x + dx < width, y + dy < height else { return 0 }
                            return Light.table[Int(old[i + (dy * width + dx) * 4 + c])]
                        }
                        let (a, b) = (light(1, 1) - light(0, 0), light(1, 0) - light(0, 1))
                        pixels[i + c] = Light.byte((a * a + b * b) * intensity)
                    }
                }
            }
        }
    }

    /// Darker towards the corners. A radius beyond 2 changes nothing more.
    func vignette(_ intensity: Float, _ radius: Float) -> CIImage {
        redrawn { pixels, width, height in
            let half = Float(min(width, height)) / 2 * Float(2).squareRoot()
            let reach = 2.301 / (4 - min(2, max(0, radius))) / half
            let (midX, midY) = (Float(width - 1) / 2, Float(height - 1) / 2)
            for y in 0..<height {
                for x in 0..<width {
                    let (dx, dy) = (Float(x) - midX, Float(y) - midY)
                    let turn = min(.pi / 2, (dx * dx + dy * dy).squareRoot() * reach)
                    let times = pow(max(0, cos(turn)), 1.5 * intensity)
                    let i = (y * width + x) * 4
                    for c in 0..<3 { pixels[i + c] = Light.byte(Light.table[Int(pixels[i + c])] * times) }
                }
            }
        }
    }

    /// Takes the change that a blur makes the other way.
    func sharpened(_ intensity: Float, against blurred: CIImage) -> CIImage {
        guard let soft = blurred.cgImage?.pixels() else { return self }
        return redrawn { pixels, _, _ in
            guard soft.count == pixels.count else { return }
            for i in 0..<pixels.count where i % 4 != 3 {
                let own = Light.table[Int(pixels[i])]
                pixels[i] = Light.byte(own + (own - Light.table[Int(soft[i])]) * intensity)
            }
        }
    }

    /// Every pixel takes the color that is at a point nearby. Points beyond the image count as its edge.
    private func taken(from point: @escaping (_ x: Float, _ y: Float) -> SIMD2<Float>) -> CIImage {
        redrawn { pixels, width, height in
            let old = pixels
            for y in 0..<height {
                for x in 0..<width {
                    let p = point(Float(x) + 0.5, Float(y) + 0.5)
                    let (fromX, fromY) = (min(width - 1, max(0, Int(p.x))), min(height - 1, max(0, Int(p.y))))
                    for c in 0..<4 { pixels[(y * width + x) * 4 + c] = old[(fromY * width + fromX) * 4 + c] }
                }
            }
        }
    }

    /// Squares of `size`, one of which has a corner at `center`. Each has the color of its middle.
    func pixellated(_ size: CGFloat, _ center: CGPoint) -> CIImage {
        let size = Float(max(1, size))
        let corner = SIMD2(Float(center.x - core.minX), Float(core.maxY - center.y))
        return taken { x, y in
            (((SIMD2(x, y) - corner) / size).rounded(.down) + 0.5) * size + corner
        }
    }

    /// Cells around points that are scattered over a grid, always in the same way.
    func crystallized(_ radius: CGFloat) -> CIImage {
        let size = Float(max(1, radius))
        let (columns, rows) = (Int(Float(core.width) / size) + 3, Int(Float(core.height) / size) + 3)
        func scattered(_ n: Int) -> Float {
            var h = UInt32(truncatingIfNeeded: n) &* 0x9E37_79B1
            h = (h ^ (h >> 15)) &* 0x85EB_CA77
            return Float((h ^ (h >> 13)) & 0xFFFF) / 65535
        }
        let points = (0..<(columns * rows)).map { n in
            SIMD2(
                (Float(n % columns) - 1 + scattered(n * 2)) * size,
                (Float(n / columns) - 1 + scattered(n * 2 + 1)) * size)
        }
        return taken { x, y in
            let (column, row) = (Int(x / size) + 1, Int(y / size) + 1)
            var (best, nearest) = (Float.infinity, SIMD2(x, y))
            for r in max(0, row - 1)...min(rows - 1, row + 1) {
                for c in max(0, column - 1)...min(columns - 1, column + 1) {
                    let d = points[r * columns + c] - SIMD2(x, y)
                    let far = d.x * d.x + d.y * d.y
                    if far < best { (best, nearest) = (far, points[r * columns + c]) }
                }
            }
            return nearest
        }
    }

    /// A gray for each color, by a curve from black to white.
    func toned(_ curve: [Float], _ gray: (SIMD3<Float>) -> Float) -> CIImage {
        mapped { c in
            let at = min(1, max(0, gray(c))) * Float(curve.count - 1)
            let step = min(curve.count - 2, Int(at))
            let tone = curve[step] + (curve[step + 1] - curve[step]) * (at - Float(step))
            return SIMD3(repeating: Light.of(Double(tone) / 255))
        }
    }
}
