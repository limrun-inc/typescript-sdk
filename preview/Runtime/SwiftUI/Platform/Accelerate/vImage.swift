// Blurs for pixels in memory, the one part of vImage that image packages use.

public typealias vImagePixelCount = UInt
public typealias vImage_Error = Int
public typealias vImage_Flags = UInt32
public typealias Pixel_8888 = (UInt8, UInt8, UInt8, UInt8)
public let kvImageNoFlags = 0
public let kvImageEdgeExtend = 8
public let kvImageNoError = 0
public let kvImageInvalidParameter = -21773

public struct vImage_Buffer {
    public var data: UnsafeMutableRawPointer!, height: vImagePixelCount, width: vImagePixelCount, rowBytes: Int
    public init() { (data, height, width, rowBytes) = (nil, 0, 0, 0) }
    public init(data: UnsafeMutableRawPointer!, height: vImagePixelCount, width: vImagePixelCount, rowBytes: Int) {
        (self.data, self.height, self.width, self.rowBytes) = (data, height, width, rowBytes)
    }
}

/// Makes every pixel the average of the box around it. Beyond the edges the last pixel goes on.
@discardableResult public func vImageBoxConvolve_ARGB8888(
    _ from: UnsafePointer<vImage_Buffer>, _ to: UnsafePointer<vImage_Buffer>, _ temporary: UnsafeMutableRawPointer?,
    _ x: vImagePixelCount, _ y: vImagePixelCount, _ kernelHeight: UInt32, _ kernelWidth: UInt32,
    _ background: UnsafePointer<UInt8>?, _ flags: vImage_Flags
) -> vImage_Error {
    let (from, to) = (from.pointee, to.pointee)
    let (width, height) = (Int(to.width), Int(to.height))
    guard kernelWidth % 2 == 1, kernelHeight % 2 == 1, x == 0, y == 0, let source = from.data, let target = to.data,
        from.width >= to.width, from.height >= to.height
    else { return kvImageInvalidParameter }
    guard width > 0, height > 0 else { return kvImageNoError }
    var middle = [UInt8](repeating: 0, count: width * height * 4)
    /// One row or column at a time. The sum of a box follows from the one before it.
    func run(
        _ from: UnsafePointer<UInt8>, _ step: Int, _ to: UnsafeMutablePointer<UInt8>, _ stepTo: Int, _ count: Int,
        _ size: Int
    ) {
        let half = size / 2
        for part in 0..<4 {
            func at(_ i: Int) -> Int { Int(from[min(count - 1, max(0, i)) * step + part]) }
            var sum = size / 2
            for i in -half...half { sum += at(i) }
            for i in 0..<count {
                to[i * stepTo + part] = UInt8(sum / size)
                sum += at(i + half + 1) - at(i - half)
            }
        }
    }
    middle.withUnsafeMutableBufferPointer { middle in
        for row in 0..<height {
            run(
                source.assumingMemoryBound(to: UInt8.self) + row * from.rowBytes, 4,
                middle.baseAddress! + row * width * 4, 4,
                width, Int(kernelWidth))
        }
        for column in 0..<width {
            run(
                UnsafePointer(middle.baseAddress!) + column * 4, width * 4,
                target.assumingMemoryBound(to: UInt8.self) + column * 4, to.rowBytes, height, Int(kernelHeight))
        }
    }
    return kvImageNoError
}
