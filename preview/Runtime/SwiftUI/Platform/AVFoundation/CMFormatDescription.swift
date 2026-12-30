/// How a camera's films look. No app gets one, because there is no camera.
public final class CMFormatDescription: NSObject, @unchecked Sendable { private override init() {} }
public typealias CMVideoFormatDescription = CMFormatDescription
public struct CMVideoDimensions: Hashable, Sendable {
    public var width: Int32, height: Int32
    public init(width: Int32 = 0, height: Int32 = 0) { (self.width, self.height) = (width, height) }
}
public func CMVideoFormatDescriptionGetDimensions(_ description: CMVideoFormatDescription) -> CMVideoDimensions {
    CMVideoDimensions()
}
