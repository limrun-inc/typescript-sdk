// Measures how much room iOS gives to symbols, for Web/symbols/sizes.txt. Specs/Images/Symbols.md says what it prints.
// It runs in a simulator, with the names one to a line in a file. What comes after a name is left out:
//   xcrun -sdk iphonesimulator swiftc -target arm64-apple-ios26.0-simulator Scripts/symbol-sizes.swift -o sizes
//   xcrun simctl spawn booted $PWD/sizes $PWD/Web/symbols/sizes.txt > new.txt
import UIKit

func symbol(_ name: String, _ points: CGFloat) -> UIImage? {
    UIImage(
        systemName: name,
        withConfiguration: UIImage.SymbolConfiguration(pointSize: points, weight: .regular, scale: .medium))
}

/// The pixels that are drawn on, with one pixel to a point.
func ink(_ image: UIImage) -> CGRect {
    let room = 20
    let (width, height) = (
        Int(image.size.width.rounded(.up)) + 2 * room, Int(image.size.height.rounded(.up)) + 2 * room
    )
    let context = CGContext(
        data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
        space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    context.translateBy(x: 0, y: CGFloat(height))
    context.scaleBy(x: 1, y: -1)
    UIGraphicsPushContext(context)
    image.withTintColor(.black, renderingMode: .alwaysOriginal).draw(at: CGPoint(x: room, y: room))
    UIGraphicsPopContext()
    let pixels = context.data!.assumingMemoryBound(to: UInt8.self)
    var found = CGRect.null
    for y in 0..<height {
        for x in 0..<width where pixels[(y * width + x) * 4 + 3] > 40 {
            found = found.union(CGRect(x: x - room, y: y - room, width: 1, height: 1))
        }
    }
    return found
}

for line in try String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8).split(separator: "\n") {
    let name = String(line.split(separator: " ")[0])
    guard let small = symbol(name, 17), let large = symbol(name, 100) else { continue }
    let drawn = ink(large)
    let numbers = [
        small.size.width * 3, small.size.height * 3, (small.baselineOffsetFromBottom ?? 0) * 3, drawn.minX, drawn.minY,
        large.size.width - drawn.maxX, large.size.height - drawn.maxY,
    ]
    print(name, numbers.map { String(Int($0.rounded())) }.joined(separator: " "))
}
