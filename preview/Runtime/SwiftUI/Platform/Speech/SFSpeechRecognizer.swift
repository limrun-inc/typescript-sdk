public struct SFSpeechError: Error, Hashable, Sendable {
    public enum Code: Int, Sendable {
        case internalServiceError = 1, audioReadFailed = 2, undefinedTemplateClassName = 7, malformedSupplementalModel =
            8,
            timeout = 9, missingParameter = 10, assetLocaleNotAllocated = 15
    }
    public let code: Code
    public init(_ code: Code) { self.code = code }
}

public enum SFSpeechRecognizerAuthorizationStatus: Int, Sendable { case notDetermined, denied, restricted, authorized }
public enum SFSpeechRecognitionTaskHint: Int, Sendable { case unspecified, dictation, search, confirmation }

/// Never available, as without a network on a device that has no model of its own.
public final class SFSpeechRecognizer: NSObject, @unchecked Sendable {
    public let locale: Locale
    public weak var delegate: (any SFSpeechRecognizerDelegate)?
    public var defaultTaskHint = SFSpeechRecognitionTaskHint.unspecified, supportsOnDeviceRecognition = false
    public convenience override init() { self.init(locale: .current)! }
    public init?(locale: Locale) { self.locale = locale }
    public var isAvailable: Bool { false }
    public class func supportedLocales() -> Set<Locale> { [] }
    public class func authorizationStatus() -> SFSpeechRecognizerAuthorizationStatus { .restricted }
    public class func requestAuthorization(_ f: @escaping @Sendable (SFSpeechRecognizerAuthorizationStatus) -> Void) {
        _later(0) { f(.restricted) }
    }
    @discardableResult public func recognitionTask(
        with request: SFSpeechRecognitionRequest,
        resultHandler f: @escaping (SFSpeechRecognitionResult?, (any Error)?) -> Void
    ) -> SFSpeechRecognitionTask {
        nonisolated(unsafe) let f = f
        _later(0) { f(nil, SFSpeechError(.internalServiceError)) }
        return SFSpeechRecognitionTask()
    }
}
public protocol SFSpeechRecognizerDelegate: AnyObject {
    func speechRecognizer(_ speechRecognizer: SFSpeechRecognizer, availabilityDidChange available: Bool)
}
extension SFSpeechRecognizerDelegate {
    public func speechRecognizer(_ speechRecognizer: SFSpeechRecognizer, availabilityDidChange available: Bool) {}
}

open class SFSpeechRecognitionRequest: NSObject {
    public var taskHint = SFSpeechRecognitionTaskHint.unspecified, shouldReportPartialResults = true,
        requiresOnDeviceRecognition = false, addsPunctuation = false, contextualStrings: [String] = []
}
public final class SFSpeechURLRecognitionRequest: SFSpeechRecognitionRequest {
    public let url: URL
    public init(url: URL) { self.url = url }
}
public final class SFSpeechAudioBufferRecognitionRequest: SFSpeechRecognitionRequest {
    public func append(_ buffer: AVAudioPCMBuffer) {}
    public func endAudio() {}
}
public final class SFSpeechRecognitionTask: NSObject {
    public private(set) var isCancelled = false
    public let isFinishing = true
    public func finish() {}
    public func cancel() { isCancelled = true }
}
public final class SFSpeechRecognitionResult: NSObject {
    public let bestTranscription: SFTranscription, transcriptions: [SFTranscription], isFinal: Bool
    private init(_ one: SFTranscription) { (bestTranscription, transcriptions, isFinal) = (one, [one], true) }
}
public final class SFTranscription: NSObject {
    public let formattedString: String
    private init(_ text: String) { formattedString = text }
}
