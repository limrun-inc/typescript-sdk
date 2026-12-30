// Draws the browser window frame for Chrome instances in src/assets from plain shapes: a title bar
// with the window's three buttons above a transparent screen opening, inside a thin border. The
// stream already shows Chrome's tabs and address bar, so the title bar carries nothing else, and it
// takes the color of Chrome's tab strip so the two read as one window top.
// The opening matches the browser's 1280 × 800 display. Its share of the frame goes in chrome.screen
// in src/frame-assets.ts, which this script prints.
// Usage: swift scripts/draw-browser-frame.swift <out dir>, then convert the PNG to webp:
//   cwebp -q 90 -alpha_q 100 <out dir>/browser_window.png -o src/assets/browser_window_frame.webp
import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

let outDir = CommandLine.arguments[1]
let scale: CGFloat = 2

let screen = CGSize(width: 1280, height: 800)
let border: CGFloat = 2
let titleBar: CGFloat = 38
let radius: CGFloat = 14
let W = screen.width + 2 * border
let H = titleBar + screen.height + border
let opening = CGRect(x: border, y: titleBar, width: screen.width, height: screen.height)

func rgb(_ hex: UInt32, _ a: CGFloat = 1) -> CGColor {
    CGColor(red: CGFloat((hex >> 16) & 0xff) / 255, green: CGFloat((hex >> 8) & 0xff) / 255,
            blue: CGFloat(hex & 0xff) / 255, alpha: a)
}

// A rectangle with its own radius on the top and the bottom corners, in top-left coordinates.
func window(_ r: CGRect, top: CGFloat, bottom: CGFloat) -> CGPath {
    let p = CGMutablePath()
    p.move(to: CGPoint(x: r.minX + top, y: r.minY))
    p.addLine(to: CGPoint(x: r.maxX - top, y: r.minY))
    p.addArc(tangent1End: CGPoint(x: r.maxX, y: r.minY), tangent2End: CGPoint(x: r.maxX, y: r.minY + top), radius: top)
    p.addLine(to: CGPoint(x: r.maxX, y: r.maxY - bottom))
    p.addArc(tangent1End: CGPoint(x: r.maxX, y: r.maxY), tangent2End: CGPoint(x: r.maxX - bottom, y: r.maxY), radius: bottom)
    p.addLine(to: CGPoint(x: r.minX + bottom, y: r.maxY))
    p.addArc(tangent1End: CGPoint(x: r.minX, y: r.maxY), tangent2End: CGPoint(x: r.minX, y: r.maxY - bottom), radius: bottom)
    p.addLine(to: CGPoint(x: r.minX, y: r.minY + top))
    p.addArc(tangent1End: CGPoint(x: r.minX, y: r.minY), tangent2End: CGPoint(x: r.minX + top, y: r.minY), radius: top)
    p.closeSubpath()
    return p
}

let ctx = CGContext(data: nil, width: Int(W * scale), height: Int(H * scale), bitsPerComponent: 8, bytesPerRow: 0,
                    space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
ctx.scaleBy(x: scale, y: scale)
ctx.translateBy(x: 0, y: H)
ctx.scaleBy(x: 1, y: -1)   // top-left coordinates from here on

let outer = CGRect(x: 0, y: 0, width: W, height: H)
// The border, then the window's body in the tab strip's color.
ctx.addPath(window(outer, top: radius, bottom: radius))
ctx.setFillColor(rgb(0xb4c4dc))
ctx.fillPath()
ctx.addPath(window(outer.insetBy(dx: border, dy: border), top: radius - border, bottom: radius - border))
ctx.setFillColor(rgb(0xd1e3fe))
ctx.fillPath()

// The window's buttons, centered in the title bar.
let dot: CGFloat = 13, gap: CGFloat = 8, inset: CGFloat = 14
for (i, color) in [UInt32(0xee6a5f), 0xf5bd4f, 0x61c454].enumerated() {
    let r = CGRect(x: inset + CGFloat(i) * (dot + gap), y: (titleBar + border - dot) / 2, width: dot, height: dot)
    ctx.setFillColor(rgb(color))
    ctx.fillEllipse(in: r)
    ctx.setStrokeColor(rgb(0x000000, 0.18))
    ctx.setLineWidth(0.6)
    ctx.strokeEllipse(in: r.insetBy(dx: 0.3, dy: 0.3))
}

// The opening, with the window's inner radius at its bottom corners, so the frame covers the
// stream's square corners there.
ctx.addPath(window(opening, top: 0, bottom: radius - border))
ctx.setBlendMode(.clear)
ctx.fillPath()

let path = "\(outDir)/browser_window.png"
let d = CGImageDestinationCreateWithURL(URL(fileURLWithPath: path) as CFURL, UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(d, ctx.makeImage()!, nil)
CGImageDestinationFinalize(d)
print(String(format: "screen: { left: %.6f, top: %.6f, width: %.6f, height: %.6f }",
             opening.minX / W, opening.minY / H, opening.width / W, opening.height / H))
