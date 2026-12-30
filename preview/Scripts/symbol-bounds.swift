// Finds the box each icon's ink fills, so symbols lay out like SF Symbols. Prints "name x y w h" in 56-unit space.
import AppKit
let dir = CommandLine.arguments[1]
let k = 6
let n = 56 * k
for f in try FileManager.default.contentsOfDirectory(atPath: dir).sorted() where f.hasSuffix(".svg") {
    guard let img = NSImage(contentsOfFile: dir + "/" + f) else { continue }
    let c = CGContext(
        data: nil, width: n, height: n, bitsPerComponent: 8, bytesPerRow: n * 4, space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    NSGraphicsContext.current = NSGraphicsContext(cgContext: c, flipped: false)
    img.draw(in: NSRect(x: 0, y: 0, width: n, height: n))
    let p = c.data!.assumingMemoryBound(to: UInt8.self)
    var a = n
    var b = n
    var r = -1
    var l = -1
    for y in 0..<n {
        for x in 0..<n where p[(y * n + x) * 4 + 3] > 24 {
            a = min(a, x)
            r = max(r, x)
            b = min(b, y)
            l = max(l, y)
        }
    }
    if r < 0 { continue }
    func u(_ v: Int) -> String { String(format: "%.1f", Double(v) / Double(k)) }
    print(f.dropLast(4), u(a), u(b), u(r - a + 1), u(l - b + 1))
}
