// The page has no sound session, so these remember what they are told.

public final class AVAudioSession: NSObject, @unchecked Sendable {
    public struct Category: RawRepresentable, Hashable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public static let ambient = Self(rawValue: "ambient"), soloAmbient = Self(rawValue: "soloAmbient"),
            playback = Self(rawValue: "playback"), record = Self(rawValue: "record"),
            playAndRecord = Self(rawValue: "playAndRecord")
    }
    public struct Mode: RawRepresentable, Hashable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public static let `default` = Self(rawValue: "default"), measurement = Self(rawValue: "measurement"),
            voiceChat = Self(rawValue: "voiceChat"), moviePlayback = Self(rawValue: "moviePlayback"),
            spokenAudio = Self(rawValue: "spokenAudio")
    }
    public struct CategoryOptions: OptionSet, Sendable {
        public let rawValue: UInt
        public init(rawValue: UInt) { self.rawValue = rawValue }
        public static let mixWithOthers = Self(rawValue: 1), duckOthers = Self(rawValue: 2),
            allowBluetoothHFP = Self(rawValue: 4), defaultToSpeaker = Self(rawValue: 8),
            allowBluetoothA2DP = Self(rawValue: 32)
    }
    public struct SetActiveOptions: OptionSet, Sendable {
        public let rawValue: UInt
        public init(rawValue: UInt) { self.rawValue = rawValue }
        public static let notifyOthersOnDeactivation = Self(rawValue: 1)
    }
    public enum InterruptionType: UInt, Sendable { case ended, began }
    public static let interruptionNotification = Notification.Name("AVAudioSessionInterruption"),
        mediaServicesWereResetNotification = Notification.Name("AVAudioSessionMediaServicesWereReset"),
        routeChangeNotification = Notification.Name("AVAudioSessionRouteChange")
    private static let shared = AVAudioSession()
    public static func sharedInstance() -> AVAudioSession { shared }
    public private(set) var category = Category.soloAmbient, mode = Mode.default
    public func setCategory(_ category: Category) throws { self.category = category }
    public func setCategory(_ category: Category, mode: Mode, options: CategoryOptions = []) throws {
        (self.category, self.mode) = (category, mode)
    }
    public func setActive(_ active: Bool, options: SetActiveOptions = []) throws {}
}
public let AVAudioSessionInterruptionTypeKey = "AVAudioSessionInterruptionTypeKey"

public final class AVAudioApplication: NSObject, @unchecked Sendable {
    public enum recordPermission: Int, Sendable { case undetermined, denied, granted }
    public static let shared = AVAudioApplication()
    public var recordPermission: recordPermission { .denied }
    public static func requestRecordPermission() async -> Bool { false }
}
