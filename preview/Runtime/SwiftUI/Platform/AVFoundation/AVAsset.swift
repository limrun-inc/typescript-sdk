// Films cannot be played or read yet. These let packages build that can show a picture from one.

public struct CMTime: Hashable, Comparable, Sendable {
    public var value: Int64, timescale: Int32
    public init(value: Int64, timescale: Int32) { (self.value, self.timescale) = (value, timescale) }
    public init(seconds: Double, preferredTimescale scale: Int32) {
        (value, timescale) = (Int64((seconds * Double(scale)).rounded()), scale)
    }
    public static let zero = Self(value: 0, timescale: 1)
    /// Not known, as the length of a live film.
    public static let indefinite = Self(value: 0, timescale: 0)
    public var isValid: Bool { true }
    public var isNumeric: Bool { timescale != 0 }
    public var isIndefinite: Bool { timescale == 0 }
    public var seconds: Double { timescale == 0 ? .nan : Double(value) / Double(timescale) }
    public static func < (a: Self, b: Self) -> Bool { a.seconds < b.seconds }
}
extension NSValue {
    /// Foundation has no values for times here, so it keeps the seconds.
    public convenience init(time: CMTime) {
        var seconds = time.seconds
        self.init(bytes: &seconds, objCType: "d")
    }
}
open class AVAsset: NSObject, @unchecked Sendable {
    let source: URL?
    public init(url: URL?) { source = url }
}
public final class AVURLAsset: AVAsset, @unchecked Sendable {
    public var url: URL { source! }
    public init(url: URL, options: [String: Any]? = nil) { super.init(url: url) }
}
public final class AVAssetImageGenerator: NSObject {
    public enum Result: Int, Sendable { case succeeded, failed, cancelled }
    public let asset: AVAsset
    public var appliesPreferredTrackTransform = false, maximumSize = CGSize.zero
    public init(asset: AVAsset) { self.asset = asset }
    public func generateCGImagesAsynchronously(
        forTimes times: [NSValue],
        completionHandler f: @escaping @Sendable (CMTime, CGImage?, CMTime, Result, (any Error)?) -> Void
    ) {
        Host.warn("Pictures from films are not supported yet")
        for _ in times { _later(0) { f(.zero, nil, .zero, .failed, CocoaError(.fileReadUnsupportedScheme)) } }
    }
    public func image(at time: CMTime) async throws -> (image: CGImage, actualTime: CMTime) {
        Host.warn("Pictures from films are not supported yet")
        throw CocoaError(.fileReadUnsupportedScheme)
    }
    public func cancelAllCGImageGeneration() {}
}

public let AVAssetExportPresetLowQuality = "AVAssetExportPresetLowQuality"
public let AVAssetExportPresetMediumQuality = "AVAssetExportPresetMediumQuality"
public let AVAssetExportPresetHighestQuality = "AVAssetExportPresetHighestQuality"
public let AVAssetExportPresetPassthrough = "AVAssetExportPresetPassthrough"
public let AVAssetExportPreset1280x720 = "AVAssetExportPreset1280x720"
public let AVAssetExportPreset1920x1080 = "AVAssetExportPreset1920x1080"
public struct AVFileType: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let mp4 = Self(rawValue: "public.mpeg-4"), mov = Self(rawValue: "com.apple.quicktime-movie"),
        m4v = Self(rawValue: "com.apple.m4v-video"), m4a = Self(rawValue: "com.apple.m4a-audio"),
        wav = Self(rawValue: "com.microsoft.waveform-audio"), mp3 = Self(rawValue: "public.mp3")
}
/// Writes a film in another size. No preset works for any film here, so apps get none of these.
public final class AVAssetExportSession: NSObject {
    public var outputURL: URL?, outputFileType: AVFileType?, shouldOptimizeForNetworkUse = false
    public init?(asset: AVAsset, presetName: String) {
        Host.warn("Films cannot be exported")
        return nil
    }
    public func export(to url: URL, as type: AVFileType) async throws {}
    public func cancelExport() {}
}
