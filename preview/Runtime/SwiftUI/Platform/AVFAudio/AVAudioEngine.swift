// The page does not ask for the microphone yet. The input has no channels, as on a device without a microphone.

public final class AVAudioTime: NSObject, @unchecked Sendable {}
public typealias AVAudioNodeTapBlock = (AVAudioPCMBuffer, AVAudioTime) -> Void
open class AVAudioNode: NSObject, @unchecked Sendable {
    public func outputFormat(forBus bus: AVAudioNodeBus) -> AVAudioFormat {
        AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 0, channels: 0, interleaved: false)!
    }
    public func installTap(
        onBus bus: AVAudioNodeBus, bufferSize: AVAudioFrameCount, format: AVAudioFormat?,
        block: @escaping AVAudioNodeTapBlock
    ) {}
    public func removeTap(onBus bus: AVAudioNodeBus) {}
}
public final class AVAudioInputNode: AVAudioNode, @unchecked Sendable {}
public final class AVAudioEngine: NSObject, @unchecked Sendable {
    public let inputNode = AVAudioInputNode()
    public private(set) var isRunning = false
    public func prepare() {}
    public func start() throws { throw CocoaError(.featureUnsupported) }
    public func stop() { isRunning = false }
}
extension NSNotification.Name {
    public static let AVAudioEngineConfigurationChange = Self("AVAudioEngineConfigurationChange")
}

public enum AVAudioConverterInputStatus: Int, Sendable { case haveData, noDataNow, endOfStream }
public enum AVAudioConverterOutputStatus: Int, Sendable { case haveData, inputRanDry, endOfStream, error }
public enum AVAudioConverterPrimeMethod: Int, Sendable { case pre, normal, none }
public final class AVAudioConverter: NSObject, @unchecked Sendable {
    public let inputFormat: AVAudioFormat, outputFormat: AVAudioFormat
    public var primeMethod = AVAudioConverterPrimeMethod.normal
    public init?(from: AVAudioFormat, to: AVAudioFormat) { (inputFormat, outputFormat) = (from, to) }
    @discardableResult public func convert(
        to buffer: AVAudioPCMBuffer, error: UnsafeMutablePointer<NSError?>?,
        withInputFrom block: (AVAudioFrameCount, UnsafeMutablePointer<AVAudioConverterInputStatus>) -> AVAudioPCMBuffer?
    ) -> AVAudioConverterOutputStatus {
        Host.warn("Converting sound is not supported yet")
        return .error
    }
}
public final class AVAudioFile: NSObject, @unchecked Sendable {
    public let processingFormat: AVAudioFormat
    public init(forReading url: URL) throws {
        Host.warn("Sound files cannot be read yet")
        throw CocoaError(.featureUnsupported)
    }
    public func read(into buffer: AVAudioPCMBuffer, frameCount: AVAudioFrameCount) throws {}
}
