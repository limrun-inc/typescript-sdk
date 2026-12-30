public let AVSpeechUtteranceMinimumSpeechRate: Float = 0
public let AVSpeechUtteranceMaximumSpeechRate: Float = 1
public let AVSpeechUtteranceDefaultSpeechRate: Float = 0.5
public enum AVSpeechBoundary: Int, Sendable { case immediate, word }
public final class AVSpeechSynthesisVoice: NSObject, @unchecked Sendable {
    public let language: String
    public init?(language: String?) { self.language = language ?? Locale.current.identifier }
    public static func currentLanguageCode() -> String { Locale.current.identifier }
}
public final class AVSpeechUtterance: NSObject, @unchecked Sendable {
    public let speechString: String
    public var voice: AVSpeechSynthesisVoice?, rate = AVSpeechUtteranceDefaultSpeechRate
    public var pitchMultiplier: Float = 1, volume: Float = 1, preUtteranceDelay = 0.0, postUtteranceDelay = 0.0
    public init(string: String) { speechString = string }
}
@MainActor @preconcurrency public protocol AVSpeechSynthesizerDelegate: AnyObject {
    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didStart utterance: AVSpeechUtterance)
    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance)
    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance)
}
extension AVSpeechSynthesizerDelegate {
    public func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didStart utterance: AVSpeechUtterance) {}
    public func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {}
    public func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {}
}
/// Speaks with the browser's voices.
@MainActor @preconcurrency public final class AVSpeechSynthesizer: NSObject {
    public weak var delegate: (any AVSpeechSynthesizerDelegate)?
    private var waiting: [AVSpeechUtterance] = [], isStopped = false
    public private(set) var isSpeaking = false
    public nonisolated override init() { super.init() }

    public func speak(_ utterance: AVSpeechUtterance) {
        waiting.append(utterance)
        guard !isSpeaking else { return }
        isSpeaking = true
        Task { @MainActor in
            while !waiting.isEmpty {
                let next = waiting.removeFirst()
                isStopped = false
                delegate?.speechSynthesizer(self, didStart: next)
                // The browser's normal rate is 1, and iOS has it at a half.
                _ = try? await BrowserFetch.fetch(
                    "SPEAK", next.voice?.language.replacingOccurrences(of: "_", with: "-") ?? "",
                    ["rate": "\(next.rate * 2)", "pitch": "\(next.pitchMultiplier)", "volume": "\(next.volume)"],
                    Data(next.speechString.utf8))
                if isStopped {
                    delegate?.speechSynthesizer(self, didCancel: next)
                } else {
                    delegate?.speechSynthesizer(self, didFinish: next)
                }
            }
            isSpeaking = false
        }
    }
    @discardableResult public func stopSpeaking(at boundary: AVSpeechBoundary) -> Bool {
        guard isSpeaking else { return false }
        waiting = []
        isStopped = true
        Host.call("hush", "")
        return true
    }
}
