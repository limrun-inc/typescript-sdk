/// A picture out of a film. Nothing here makes any.
public final class CVBuffer: @unchecked Sendable { private init() {} }
public typealias CVImageBuffer = CVBuffer
public typealias CVPixelBuffer = CVBuffer
public final class IOSurfaceRef: @unchecked Sendable { private init() {} }
public func CVPixelBufferGetIOSurface(_ buffer: CVPixelBuffer?) -> Unmanaged<IOSurfaceRef>? { nil }
public let kCVPixelBufferPixelFormatTypeKey = "PixelFormatType" as CFString
public let kCVPixelBufferIOSurfacePropertiesKey = "IOSurfaceProperties" as CFString
public let kCVPixelBufferWidthKey = "Width" as CFString
public let kCVPixelBufferHeightKey = "Height" as CFString
public let kCVPixelBufferMetalCompatibilityKey = "MetalCompatibility" as CFString
public let kCVPixelFormatType_32BGRA: UInt32 = 0x4247_5241

/// Unpacks films for apps that show every picture themselves. Here it says that no decoder is there.
public final class VTDecompressionSession: Sendable { private init() {} }
public let kVTCouldNotFindVideoDecoderErr: OSStatus = -12906
public let kVTInvalidSessionErr: OSStatus = -12903

public struct VTDecodeFrameFlags: OptionSet, Sendable {
    public let rawValue: UInt32
    public init(rawValue: UInt32) { self.rawValue = rawValue }
}
public struct VTDecodeInfoFlags: OptionSet, Sendable {
    public let rawValue: UInt32
    public init(rawValue: UInt32) { self.rawValue = rawValue }
}
public struct VTDecompressionOutputCallbackRecord {}

public func VTDecompressionSessionCreate(
    allocator: CFAllocator?, formatDescription: CMVideoFormatDescription, decoderSpecification: CFDictionary?,
    imageBufferAttributes: CFDictionary?, outputCallback: UnsafePointer<VTDecompressionOutputCallbackRecord>?,
    decompressionSessionOut: UnsafeMutablePointer<VTDecompressionSession?>
) -> OSStatus {
    decompressionSessionOut.pointee = nil
    return kVTCouldNotFindVideoDecoderErr
}
public func VTDecompressionSessionDecodeFrame(
    _ session: VTDecompressionSession, sampleBuffer: CMSampleBuffer, flags: VTDecodeFrameFlags,
    infoFlagsOut: UnsafeMutablePointer<VTDecodeInfoFlags>?,
    outputHandler: @escaping (OSStatus, VTDecodeInfoFlags, CVImageBuffer?, CMTime, CMTime) -> Void
) -> OSStatus { kVTInvalidSessionErr }
public func VTDecompressionSessionInvalidate(_ session: VTDecompressionSession) {}
@discardableResult public func VTCreateCGImageFromCVPixelBuffer(
    _ buffer: CVPixelBuffer, options: CFDictionary?, imageOut: UnsafeMutablePointer<CGImage?>
) -> OSStatus {
    imageOut.pointee = nil
    return kVTCouldNotFindVideoDecoderErr
}
