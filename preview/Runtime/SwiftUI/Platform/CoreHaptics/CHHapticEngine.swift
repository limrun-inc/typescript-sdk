public protocol CHHapticDeviceCapability {
    var supportsHaptics: Bool { get }
    var supportsAudio: Bool { get }
}
/// Browsers on iOS cannot tap the phone, so this behaves as on an iPad, which cannot either.
public final class CHHapticEngine: NSObject, @unchecked Sendable {
    public enum StoppedReason: Int, Sendable {
        case audioSessionInterrupt = 1, applicationSuspended, idleTimeout, notifyWhenFinished, engineDestroyed,
            gameControllerDisconnect
        case systemError = -1
    }
    public enum FinishedAction: Int, Sendable { case stopEngine = 1, leaveEngineRunning }
    private struct None: CHHapticDeviceCapability { let supportsHaptics = false, supportsAudio = false }
    public static func capabilitiesForHardware() -> any CHHapticDeviceCapability { None() }

    public var stoppedHandler: (StoppedReason) -> Void = { _ in }, resetHandler: () -> Void = {}
    public var playsHapticsOnly = false, playsAudioOnly = false, isAutoShutdownEnabled = false, isMutedForAudio = false
    public override init() { super.init() }
    public init(audioSession: AVAudioSession?) throws { throw CHHapticError(.notSupported) }
    public func start() throws { throw CHHapticError(.notSupported) }
    public func start(completionHandler: ((any Error)?) -> Void = { _ in }) {
        completionHandler(CHHapticError(.notSupported))
    }
    public func stop(completionHandler: ((any Error)?) -> Void = { _ in }) { completionHandler(nil) }
    public func notifyWhenPlayersFinished(finishedHandler: @escaping ((any Error)?) -> FinishedAction) {}
    public func makePlayer(with pattern: CHHapticPattern) throws -> any CHHapticPatternPlayer {
        throw CHHapticError(.notSupported)
    }
    public func makeAdvancedPlayer(with pattern: CHHapticPattern) throws -> any CHHapticAdvancedPatternPlayer {
        throw CHHapticError(.notSupported)
    }
    public func playPattern(from url: URL) throws { throw CHHapticError(.notSupported) }
    public func unregisterAudioResource(_ id: CHHapticAudioResourceID) throws { throw CHHapticError(.notSupported) }
    public func registerAudioResource(_ url: URL, options: [AnyHashable: Any] = [:]) throws -> CHHapticAudioResourceID {
        throw CHHapticError(.notSupported)
    }
}
public typealias CHHapticAudioResourceID = Int
public let CHHapticTimeImmediate: TimeInterval = 0
public struct CHHapticError: Error, Hashable, Sendable {
    public enum Code: Int, Sendable { case engineNotRunning = -4805, notSupported = -4809, serverInitFailed = -4898 }
    public let code: Code
    public init(_ code: Code) { self.code = code }
}

public protocol CHHapticPatternPlayer: AnyObject {
    func start(atTime time: TimeInterval) throws
    func stop(atTime time: TimeInterval) throws
    func cancel() throws
    func sendParameters(_ parameters: [CHHapticDynamicParameter], atTime time: TimeInterval) throws
}
public protocol CHHapticAdvancedPatternPlayer: CHHapticPatternPlayer {
    var loopEnabled: Bool { get set }
    var loopEnd: TimeInterval { get set }
    var playbackRate: Float { get set }
    var isMuted: Bool { get set }
    var completionHandler: ((any Error)?) -> Void { get set }
    func pause(atTime time: TimeInterval) throws
    func resume(atTime time: TimeInterval) throws
    func seek(toOffset time: TimeInterval) throws
}

public final class CHHapticPattern: NSObject {
    public let duration: TimeInterval
    public init(events: [CHHapticEvent], parameters: [CHHapticDynamicParameter]) throws {
        duration = events.map { $0.relativeTime + $0.duration }.max() ?? 0
    }
    public init(events: [CHHapticEvent], parameterCurves: [CHHapticParameterCurve]) throws {
        duration = events.map { $0.relativeTime + $0.duration }.max() ?? 0
    }
}
public final class CHHapticEvent: NSObject {
    public struct EventType: RawRepresentable, Hashable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public static let hapticTransient = Self(rawValue: "HapticTransient"),
            hapticContinuous = Self(rawValue: "HapticContinuous"), audioContinuous = Self(rawValue: "AudioContinuous"),
            audioCustom = Self(rawValue: "AudioCustom")
    }
    public struct ParameterID: RawRepresentable, Hashable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public static let hapticIntensity = Self(rawValue: "HapticIntensity"),
            hapticSharpness = Self(rawValue: "HapticSharpness"), attackTime = Self(rawValue: "AttackTime"),
            decayTime = Self(rawValue: "DecayTime"), releaseTime = Self(rawValue: "ReleaseTime"),
            sustained = Self(rawValue: "Sustained"), audioVolume = Self(rawValue: "AudioVolume"),
            audioPitch = Self(rawValue: "AudioPitch"), audioPan = Self(rawValue: "AudioPan"),
            audioBrightness = Self(rawValue: "AudioBrightness")
    }
    public let type: EventType, eventParameters: [CHHapticEventParameter]
    public var relativeTime: TimeInterval, duration: TimeInterval
    public init(
        eventType: EventType, parameters: [CHHapticEventParameter], relativeTime: TimeInterval,
        duration: TimeInterval = 0
    ) { (type, eventParameters, self.relativeTime, self.duration) = (eventType, parameters, relativeTime, duration) }
    public init(
        audioResourceID: CHHapticAudioResourceID, parameters: [CHHapticEventParameter], relativeTime: TimeInterval,
        duration: TimeInterval = 0
    ) { (type, eventParameters, self.relativeTime, self.duration) = (.audioCustom, parameters, relativeTime, duration) }
}
public final class CHHapticEventParameter: NSObject {
    public let parameterID: CHHapticEvent.ParameterID
    public var value: Float
    public init(parameterID: CHHapticEvent.ParameterID, value: Float) {
        (self.parameterID, self.value) = (parameterID, value)
    }
}
public final class CHHapticDynamicParameter: NSObject {
    public struct ID: RawRepresentable, Hashable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public static let hapticIntensityControl = Self(rawValue: "HapticIntensityControl"),
            hapticSharpnessControl = Self(rawValue: "HapticSharpnessControl"),
            audioVolumeControl = Self(rawValue: "AudioVolumeControl")
    }
    public let parameterID: ID
    public var value: Float, relativeTime: TimeInterval
    public init(parameterID: ID, value: Float, relativeTime: TimeInterval) {
        (self.parameterID, self.value, self.relativeTime) = (parameterID, value, relativeTime)
    }
}
public final class CHHapticParameterCurve: NSObject {
    public final class ControlPoint: NSObject {
        public var relativeTime: TimeInterval, value: Float
        public init(relativeTime: TimeInterval, value: Float) {
            (self.relativeTime, self.value) = (relativeTime, value)
        }
    }
    public let parameterID: CHHapticDynamicParameter.ID, controlPoints: [ControlPoint], relativeTime: TimeInterval
    public init(parameterID: CHHapticDynamicParameter.ID, controlPoints: [ControlPoint], relativeTime: TimeInterval) {
        (self.parameterID, self.controlPoints, self.relativeTime) = (parameterID, controlPoints, relativeTime)
    }
}
