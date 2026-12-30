/// How a film's pictures are packed. The browser does not say, so apps only have those they make themselves.
public final class CMFormatDescription: NSObject, @unchecked Sendable {
    /// - Parameter h264ParameterSets: Descriptions out of a film, which nothing here can read.
    public init(h264ParameterSets: [Data], nalUnitHeaderLength: Int) throws {
        if h264ParameterSets.isEmpty { throw NSError(domain: NSOSStatusErrorDomain, code: -12710) }
    }
}
public typealias CMVideoFormatDescription = CMFormatDescription
public struct CMVideoDimensions: Hashable, Sendable {
    public var width: Int32, height: Int32
    public init(width: Int32 = 0, height: Int32 = 0) { (self.width, self.height) = (width, height) }
}
public func CMVideoFormatDescriptionGetDimensions(_ description: CMVideoFormatDescription) -> CMVideoDimensions {
    CMVideoDimensions()
}
