/// Memory for parts of a film.
public final class CMBlockBuffer: @unchecked Sendable {
    public struct Flags: OptionSet, Sendable {
        public let rawValue: UInt32
        public init(rawValue: UInt32) { self.rawValue = rawValue }
        public static let assureMemoryNow = Self(rawValue: 1), alwaysCopyData = Self(rawValue: 2),
            dontOptimizeDepth = Self(rawValue: 4), permitEmptyReference = Self(rawValue: 8)
    }
    private var bytes: [UInt8]
    public init(length: Int, flags: Flags = []) throws { bytes = [UInt8](repeating: 0, count: length) }
    public var dataLength: Int { bytes.count }
    public func replaceDataBytes(with new: UnsafeRawBufferPointer, atOffset start: Int = 0) throws {
        guard start >= 0, start + new.count <= bytes.count else {
            throw NSError(domain: NSOSStatusErrorDomain, code: -12700)
        }
        bytes.replaceSubrange(start..<start + new.count, with: new)
    }
    public func dataBytes() throws -> Data { Data(bytes) }
}

public struct CMSampleTimingInfo: Hashable, Sendable {
    public var duration: CMTime, presentationTimeStamp: CMTime, decodeTimeStamp: CMTime
    public init(duration: CMTime, presentationTimeStamp: CMTime, decodeTimeStamp: CMTime) {
        (self.duration, self.presentationTimeStamp) = (duration, presentationTimeStamp)
        self.decodeTimeStamp = decodeTimeStamp
    }
}

/// Some pictures or sounds of a film with what says how to read them.
public final class CMSampleBuffer: @unchecked Sendable {
    public let dataBuffer: CMBlockBuffer?, formatDescription: CMFormatDescription?, numSamples: Int
    public init(
        dataBuffer: CMBlockBuffer?, formatDescription: CMFormatDescription?, numSamples: Int,
        sampleTimings: [CMSampleTimingInfo], sampleSizes: [Int]
    ) throws {
        (self.dataBuffer, self.formatDescription, self.numSamples) = (dataBuffer, formatDescription, numSamples)
    }
}
