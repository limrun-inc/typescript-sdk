/// Speech to text behaves as on a device that cannot do it: apps are told so before they ask for the microphone.
@MainActor @preconcurrency public protocol SpeechModule: AnyObject, Sendable {}

public final class SpeechTranscriber: SpeechModule {
    public enum TranscriptionOption: Hashable, Sendable { case etiquetteReplacements }
    public enum ReportingOption: Hashable, Sendable { case volatileResults, alternativeTranscriptions, fastResults }
    public enum ResultAttributeOption: Hashable, Sendable { case audioTimeRange, transcriptionConfidence }
    public struct Preset: Sendable {
        public static let transcription = Self(), transcriptionWithAlternatives = Self(),
            progressiveTranscription = Self(), timeIndexedTranscriptionWithAlternatives = Self(),
            timeIndexedProgressiveTranscription = Self()
    }
    public struct Result: Sendable {
        public let text: AttributedString, alternatives: [AttributedString], isFinal: Bool
    }
    nonisolated public init(locale: Locale, preset: Preset) {}
    nonisolated public init(
        locale: Locale, transcriptionOptions: Set<TranscriptionOption>, reportingOptions: Set<ReportingOption>,
        attributeOptions: Set<ResultAttributeOption>
    ) {}
    nonisolated public static var isAvailable: Bool { false }
    nonisolated public static var supportedLocales: [Locale] { get async { [] } }
    nonisolated public static var installedLocales: [Locale] { get async { [] } }
    nonisolated public static func supportedLocale(equivalentTo locale: Locale) async -> Locale? { nil }
    nonisolated public var results: AsyncThrowingStream<Result, any Error> {
        AsyncThrowingStream { $0.finish(throwing: SFSpeechError(.assetLocaleNotAllocated)) }
    }
}

public struct AnalyzerInput: @unchecked Sendable {
    public let buffer: AVAudioPCMBuffer
    public init(buffer: AVAudioPCMBuffer) { self.buffer = buffer }
}

public actor SpeechAnalyzer {
    public struct Options: Sendable {
        public enum ModelRetention: Sendable { case whileInUse, lingering, processLifetime }
        public init(priority: TaskPriority, modelRetention: ModelRetention) {}
    }
    public init(modules: [any SpeechModule], options: Options? = nil) {}
    public static func bestAvailableAudioFormat(compatibleWith modules: [any SpeechModule]) async -> AVAudioFormat? {
        nil
    }
    private var error: SFSpeechError { SFSpeechError(.assetLocaleNotAllocated) }
    public func prepareToAnalyze(in format: AVAudioFormat?) async throws { throw error }
    public func start<Pieces: AsyncSequence & Sendable>(inputSequence: Pieces) async throws
    where Pieces.Element == AnalyzerInput { throw error }
    @discardableResult public func analyzeSequence<Pieces: AsyncSequence & Sendable>(
        _ pieces: Pieces
    ) async throws -> CMTime? where Pieces.Element == AnalyzerInput { throw error }
    public func finalizeAndFinishThroughEndOfInput() async throws {}
    public func cancelAndFinishNow() async {}
}

public enum SpeechModels {
    public static func endRetention() async {}
}

public final class AssetInstallationRequest: Sendable {
    public let progress = Progress(totalUnitCount: 1)
    public func downloadAndInstall() async throws { throw SFSpeechError(.assetLocaleNotAllocated) }
}
public enum AssetInventory {
    public enum Status: Int, Comparable, Sendable {
        case unsupported, supported, downloading, installed
        public static func < (a: Self, b: Self) -> Bool { a.rawValue < b.rawValue }
    }
    public static func status(forModules modules: [any SpeechModule]) async -> Status { .unsupported }
    public static func assetInstallationRequest(
        supporting modules: [any SpeechModule]
    ) async throws -> AssetInstallationRequest? { nil }
}
