import Foundation

extension NSData {
    public enum CompressionAlgorithm: Int, Sendable { case lzfse, lz4, lzma, zlib }
    public func compressed(using algorithm: CompressionAlgorithm) throws -> NSData { throw Self.refusal() }
    public func decompressed(using algorithm: CompressionAlgorithm) throws -> NSData { throw Self.refusal() }
    private static func refusal() -> CocoaError {
        Host.warn("NSData cannot compress in a preview")
        return CocoaError(.featureUnsupported)
    }
}
