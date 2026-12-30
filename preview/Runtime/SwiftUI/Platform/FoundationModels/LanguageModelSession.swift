/// What the model may answer with. `@Generable` becomes this protocol, because the model never makes one here.
public protocol Generable: Sendable {}
extension String: Generable {}
extension Int: Generable {}
extension Double: Generable {}
extension Bool: Generable {}
extension Array: Generable where Element: Generable {}

/// Behaves as on a device that cannot run Apple Intelligence, which apps have to be ready for.
public final class SystemLanguageModel: Sendable {
    @frozen public enum Availability: Equatable, Sendable {
        public enum UnavailableReason: Equatable, Sendable {
            case deviceNotEligible, appleIntelligenceNotEnabled, modelNotReady
        }
        case available, unavailable(UnavailableReason)
    }
    public static let `default` = SystemLanguageModel()
    public var availability: Availability { .unavailable(.deviceNotEligible) }
    public var isAvailable: Bool { false }
}

public struct Instructions: ExpressibleByStringInterpolation, Sendable {
    public init(stringLiteral value: String) {}
    public init(_ text: String) {}
}
public struct Prompt: ExpressibleByStringInterpolation, Sendable {
    public init(stringLiteral value: String) {}
    public init(_ text: String) {}
}
public struct GenerationOptions: Sendable {
    public var temperature: Double?, maximumResponseTokens: Int?
    public init(temperature: Double? = nil, maximumResponseTokens: Int? = nil) {
        (self.temperature, self.maximumResponseTokens) = (temperature, maximumResponseTokens)
    }
}

public final class LanguageModelSession: Sendable {
    public enum GenerationError: Error { case assetsUnavailable }
    public struct Response<Content: Sendable>: Sendable { public let content: Content }
    /// Ends with an error before its first part.
    public struct ResponseStream<Content: Sendable>: AsyncSequence, Sendable {
        public struct Snapshot: Sendable { public let content: Content }
        public struct AsyncIterator: AsyncIteratorProtocol {
            public mutating func next() async throws -> Snapshot? { throw GenerationError.assetsUnavailable }
        }
        public func makeAsyncIterator() -> AsyncIterator { AsyncIterator() }
    }
    public var isResponding: Bool { false }
    public init(model: SystemLanguageModel = .default, instructions: Instructions? = nil) {}
    public convenience init(model: SystemLanguageModel = .default, instructions: String) {
        self.init(model: model, instructions: Instructions(instructions))
    }
    public func prewarm() {}
    @discardableResult public func respond(
        to prompt: String, options: GenerationOptions = GenerationOptions()
    ) async throws -> Response<String> { throw GenerationError.assetsUnavailable }
    @discardableResult public func respond<Content: Generable>(
        to prompt: String, generating type: Content.Type = Content.self, includeSchemaInPrompt: Bool = true,
        options: GenerationOptions = GenerationOptions()
    ) async throws -> Response<Content> { throw GenerationError.assetsUnavailable }
    public func streamResponse(
        to prompt: String, options: GenerationOptions = GenerationOptions()
    ) -> ResponseStream<String> { ResponseStream() }
    public func streamResponse<Content: Generable>(
        to prompt: String, generating type: Content.Type = Content.self, includeSchemaInPrompt: Bool = true,
        options: GenerationOptions = GenerationOptions()
    ) -> ResponseStream<Content> { ResponseStream() }
}
