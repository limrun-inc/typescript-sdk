import CoreGraphics
import Foundation
import ImageIO
import Testing
import UniformTypeIdentifiers

/// Picks a photo the way a person would.
@Suite struct DarkroomTests {
    @Test func aPickedPhotoReplacesTheOldOne() async throws {
        let folder = FileManager.default.temporaryDirectory.appending(path: "darkroom-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: folder) }
        let photo = folder.appending(path: "photo.jpg")
        try write(to: photo, width: 900, height: 600)

        try await withApp("Examples/Darkroom/Darkroom") { page in
            try await page.waitFor("PNG, 1080 × 660\nThumbnail: 240 × 147")
            try await page.pick([photo]) { try await page.tap(label: "Choose a photo") }
            try await page.waitFor("PNG, 900 × 600\nThumbnail: 240 × 160")
        }
    }

    private func write(to file: URL, width: Int, height: Int) throws {
        let context = CGContext(
            data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
            space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
        context?.setFillColor(CGColor(srgbRed: 0.2, green: 0.6, blue: 0.4, alpha: 1))
        context?.fill(CGRect(x: 0, y: 0, width: width, height: height))
        let destination = CGImageDestinationCreateWithURL(
            file as CFURL, UTType.jpeg.identifier as CFString, 1, nil)
        let image = try #require(context?.makeImage())
        CGImageDestinationAddImage(try #require(destination), image, nil)
        #expect(CGImageDestinationFinalize(try #require(destination)))
    }
}
