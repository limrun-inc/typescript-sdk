import CryptoKit
import Foundation

/// An object with a number where Core Foundation could mistake it for one of its own.
private final class Measurement: NSObject {
    let value: Double
    init(_ value: Double) { self.value = value }
    override func isEqual(_ other: Any?) -> Bool { (other as? Measurement)?.value == value }
    override var hash: Int { Int(value) }
}

func recordFoundation() {
    let text = Data("SwiftUI".utf8)
    func hex(_ bytes: some Sequence<UInt8>) -> String { bytes.map { String(format: "%02x", $0) }.joined() }
    record("hash.md5", hex(Insecure.MD5.hash(data: text)))
    record("hash.sha1", hex(Insecure.SHA1.hash(data: text)))
    record("hash.sha256", hex(SHA256.hash(data: text)))
    record("hash.sha512", hex(SHA512.hash(data: text)))
    record("hash.long", hex(SHA256.hash(data: Data(repeating: 7, count: 100_000))))

    record("objects.equal", NSArray(array: [Measurement(1)]).isEqual(to: [Measurement(1)]))
    record("objects.different", NSArray(array: [Measurement(1)]).isEqual(to: [Measurement(2)]))
    let set = NSSet(array: [Measurement(1), Measurement(1), Measurement(2)])
    record("objects.set", set.count)
}
