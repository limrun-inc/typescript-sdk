public typealias AVAudioFrameCount = UInt32
public typealias AVAudioChannelCount = UInt32
public typealias AVAudioNodeBus = Int
public enum AVAudioCommonFormat: UInt, Sendable {
    case otherFormat, pcmFormatFloat32, pcmFormatFloat64, pcmFormatInt16, pcmFormatInt32
}
/// How samples are laid out in memory.
public final class AVAudioFormat: NSObject, @unchecked Sendable {
    public let commonFormat: AVAudioCommonFormat
    public let sampleRate: Double
    public let channelCount: AVAudioChannelCount
    public let isInterleaved: Bool
    public init?(
        commonFormat: AVAudioCommonFormat, sampleRate: Double, channels: AVAudioChannelCount, interleaved: Bool
    ) {
        (self.commonFormat, self.sampleRate) = (commonFormat, sampleRate)
        (channelCount, isInterleaved) = (channels, interleaved)
    }
    public convenience init?(standardFormatWithSampleRate rate: Double, channels: AVAudioChannelCount) {
        self.init(commonFormat: .pcmFormatFloat32, sampleRate: rate, channels: channels, interleaved: false)
    }
    public override func isEqual(_ other: Any?) -> Bool {
        guard let other = other as? AVAudioFormat else { return false }
        return commonFormat == other.commonFormat && sampleRate == other.sampleRate
            && channelCount == other.channelCount && isInterleaved == other.isInterleaved
    }
}
/// Samples in memory. Only the floating-point kind has room for any.
public final class AVAudioPCMBuffer: NSObject, @unchecked Sendable {
    public let format: AVAudioFormat
    public let frameCapacity: AVAudioFrameCount
    public var frameLength: AVAudioFrameCount = 0
    public let floatChannelData: UnsafePointer<UnsafeMutablePointer<Float>>?
    public init?(pcmFormat: AVAudioFormat, frameCapacity: AVAudioFrameCount) {
        (format, self.frameCapacity) = (pcmFormat, frameCapacity)
        guard pcmFormat.commonFormat == .pcmFormatFloat32 else {
            floatChannelData = nil
            super.init()
            return
        }
        let channels = UnsafeMutablePointer<UnsafeMutablePointer<Float>>.allocate(capacity: Int(pcmFormat.channelCount))
        for index in 0..<Int(pcmFormat.channelCount) {
            channels[index] = .allocate(capacity: Int(frameCapacity))
            channels[index].initialize(repeating: 0, count: Int(frameCapacity))
        }
        floatChannelData = UnsafePointer(channels)
        super.init()
    }
    deinit {
        guard let floatChannelData else { return }
        for index in 0..<Int(format.channelCount) { floatChannelData[index].deallocate() }
        floatChannelData.deallocate()
    }
}
