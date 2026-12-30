// The hashes that CryptoKit replaced, for code from before it.

public typealias CC_LONG = UInt32
public let CC_MD5_DIGEST_LENGTH: Int32 = 16
public let CC_SHA1_DIGEST_LENGTH: Int32 = 20
public let CC_SHA256_DIGEST_LENGTH: Int32 = 32
public let CC_SHA512_DIGEST_LENGTH: Int32 = 64

private func hash<H: HashFunction>(
    _ data: UnsafeRawPointer?, _ count: CC_LONG, _ result: UnsafeMutablePointer<UInt8>?, _ kind: H.Type
) -> UnsafeMutablePointer<UInt8>? {
    var hash = H()
    hash.update(bufferPointer: UnsafeRawBufferPointer(start: data, count: Int(count)))
    hash.finalize().withUnsafeBytes { bytes in
        for (index, byte) in bytes.enumerated() { result?[index] = byte }
    }
    return result
}
@discardableResult public func CC_MD5(
    _ data: UnsafeRawPointer?, _ count: CC_LONG, _ result: UnsafeMutablePointer<UInt8>?
) -> UnsafeMutablePointer<UInt8>? { hash(data, count, result, Insecure.MD5.self) }
@discardableResult public func CC_SHA1(
    _ data: UnsafeRawPointer?, _ count: CC_LONG, _ result: UnsafeMutablePointer<UInt8>?
) -> UnsafeMutablePointer<UInt8>? { hash(data, count, result, Insecure.SHA1.self) }
@discardableResult public func CC_SHA256(
    _ data: UnsafeRawPointer?, _ count: CC_LONG, _ result: UnsafeMutablePointer<UInt8>?
) -> UnsafeMutablePointer<UInt8>? { hash(data, count, result, SHA256.self) }
@discardableResult public func CC_SHA512(
    _ data: UnsafeRawPointer?, _ count: CC_LONG, _ result: UnsafeMutablePointer<UInt8>?
) -> UnsafeMutablePointer<UInt8>? { hash(data, count, result, SHA512.self) }
