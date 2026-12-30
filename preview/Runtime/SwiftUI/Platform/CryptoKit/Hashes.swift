// The hash functions of CryptoKit, written from the standards that define them: RFC 1321 for MD5, and FIPS 180-4.

public protocol HashFunction: Sendable {
    associatedtype Digest: CryptoKitDigest
    static var blockByteCount: Int { get }
    init()
    mutating func update(bufferPointer: UnsafeRawBufferPointer)
    func finalize() -> Digest
}
extension HashFunction {
    public static func hash<D: DataProtocol>(data: D) -> Digest {
        var one = Self()
        one.update(data: data)
        return one.finalize()
    }
    public mutating func update<D: DataProtocol>(data: D) {
        for part in data.regions { part.withUnsafeBytes { update(bufferPointer: $0) } }
    }
}
public protocol CryptoKitDigest: Hashable, Sequence, CustomStringConvertible, Sendable, ContiguousBytes
where Element == UInt8 {
    static var byteCount: Int { get }
}

/// Fills blocks with what comes in and pads the last one, which all of these functions do the same way.
struct HashBlocks: Sendable {
    private var rest: [UInt8] = [], count: UInt64 = 0
    let size: Int
    init(size: Int) { self.size = size }
    mutating func add(_ bytes: UnsafeRawBufferPointer, _ each: (UnsafeRawBufferPointer) -> Void) {
        count += UInt64(bytes.count)
        var at = 0
        if !rest.isEmpty {
            at = min(size - rest.count, bytes.count)
            rest.append(contentsOf: bytes[0..<at])
            guard rest.count == size else { return }
            rest.withUnsafeBytes(each)
            rest = []
        }
        while bytes.count - at >= size {
            each(UnsafeRawBufferPointer(rebasing: bytes[at..<at + size]))
            at += size
        }
        rest.append(contentsOf: bytes[at...])
    }
    func end(isBigEndian: Bool, _ each: (UnsafeRawBufferPointer) -> Void) {
        let length = size / 8
        var last = rest + [0x80]
        while last.count % size != size - length { last.append(0) }
        last += [UInt8](repeating: 0, count: length - 8)
        let bits = count * 8
        last += (0..<8).map { UInt8(truncatingIfNeeded: bits >> UInt64(8 * (isBigEndian ? 7 - $0 : $0))) }
        last.withUnsafeBytes { all in
            for at in stride(from: 0, to: all.count, by: size) {
                each(UnsafeRawBufferPointer(rebasing: all[at..<at + size]))
            }
        }
    }
}
func bytes<T: FixedWidthInteger>(_ words: some Sequence<T>, isBigEndian: Bool = true) -> [UInt8] {
    words.flatMap { word in withUnsafeBytes(of: isBigEndian ? word.bigEndian : word.littleEndian) { [UInt8]($0) } }
}
func describe(_ name: String, _ bytes: [UInt8]) -> String {
    let digits = Array("0123456789abcdef")
    return "\(name) digest: " + String(bytes.flatMap { [digits[Int($0 >> 4)], digits[Int($0 & 15)]] })
}

/// The first bits of the fractional parts of the cube roots (for `power` 3) or square roots of the first primes.
private func fractions(_ count: Int, power: Int) -> [UInt64] {
    var primes: [UInt64] = []
    var n: UInt64 = 2
    while primes.count < count {
        if primes.allSatisfy({ n % $0 != 0 }) { primes.append(n) }
        n += 1
    }
    return primes.map { prime in
        // Finds the largest x with x^power <= prime * 2^(64 * power), a bit at a time.
        var root = Wide(0)
        for bit in stride(from: 68, through: 0, by: -1) {
            let next = root.setting(bit)
            if !next.raised(power).isAbove(Wide(prime).shifted(words: 2 * power)) { root = next }
        }
        return UInt64(root.words[0]) | UInt64(root.words[1]) << 32
    }
}
/// A whole number of any size, in words of 32 bits from the lowest.
private struct Wide {
    var words: [UInt32]
    init(_ n: UInt64) { words = [UInt32(truncatingIfNeeded: n), UInt32(n >> 32)] }
    init(words: [UInt32]) { self.words = words }
    func setting(_ bit: Int) -> Wide {
        var new = words + [UInt32](repeating: 0, count: max(0, bit / 32 + 1 - words.count))
        new[bit / 32] |= 1 << UInt32(bit % 32)
        return Wide(words: new)
    }
    func shifted(words n: Int) -> Wide { Wide(words: [UInt32](repeating: 0, count: n) + words) }
    func raised(_ power: Int) -> Wide { power == 1 ? self : raised(power - 1).times(self) }
    func times(_ other: Wide) -> Wide {
        var out = [UInt32](repeating: 0, count: words.count + other.words.count)
        for (i, a) in words.enumerated() {
            var carry: UInt64 = 0
            for (j, b) in other.words.enumerated() {
                let sum = UInt64(a) * UInt64(b) + UInt64(out[i + j]) + carry
                out[i + j] = UInt32(truncatingIfNeeded: sum)
                carry = sum >> 32
            }
            out[i + other.words.count] = UInt32(carry)
        }
        return Wide(words: out)
    }
    func isAbove(_ other: Wide) -> Bool {
        for i in stride(from: max(words.count, other.words.count) - 1, through: 0, by: -1) {
            let (a, b) = (i < words.count ? words[i] : 0, i < other.words.count ? other.words[i] : 0)
            if a != b { return a > b }
        }
        return false
    }
}
private let cubes = fractions(80, power: 3)
private let roots = fractions(8, power: 2)
private let cubes32 = cubes.prefix(64).map { UInt32($0 >> 32) }

private func block256(_ block: UnsafeRawBufferPointer, _ h: inout [UInt32]) {
    var w = [UInt32](repeating: 0, count: 64)
    for i in 0..<16 { w[i] = UInt32(bigEndian: block.loadUnaligned(fromByteOffset: i * 4, as: UInt32.self)) }
    func turn(_ x: UInt32, _ n: UInt32) -> UInt32 { x >> n | x << (32 - n) }
    for i in 16..<64 {
        let (a, b) = (w[i - 15], w[i - 2])
        w[i] = w[i - 16] &+ (turn(a, 7) ^ turn(a, 18) ^ a >> 3) &+ w[i - 7] &+ (turn(b, 17) ^ turn(b, 19) ^ b >> 10)
    }
    var (a, b, c, d, e, f, g, l) = (h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7])
    for i in 0..<64 {
        let one = l &+ (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) &+ (e & f ^ ~e & g) &+ cubes32[i] &+ w[i]
        let two = (turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) &+ (a & b ^ a & c ^ b & c)
        (l, g, f, e, d, c, b, a) = (g, f, e, d &+ one, c, b, a, one &+ two)
    }
    for (i, x) in [a, b, c, d, e, f, g, l].enumerated() { h[i] &+= x }
}
public struct SHA256: HashFunction {
    public static var blockByteCount: Int { 64 }
    public static var byteCount: Int { 32 }
    private var blocks = HashBlocks(size: 64), h = roots.map { UInt32($0 >> 32) }
    public init() {}
    public mutating func update(bufferPointer: UnsafeRawBufferPointer) {
        blocks.add(bufferPointer) { block256($0, &h) }
    }
    public func finalize() -> SHA256Digest {
        var h = h
        blocks.end(isBigEndian: true) { block256($0, &h) }
        return SHA256Digest(bytes: bytes(h))
    }
}

private func block512(_ block: UnsafeRawBufferPointer, _ h: inout [UInt64]) {
    var w = [UInt64](repeating: 0, count: 80)
    for i in 0..<16 { w[i] = UInt64(bigEndian: block.loadUnaligned(fromByteOffset: i * 8, as: UInt64.self)) }
    func turn(_ x: UInt64, _ n: UInt64) -> UInt64 { x >> n | x << (64 - n) }
    for i in 16..<80 {
        let (a, b) = (w[i - 15], w[i - 2])
        w[i] = w[i - 16] &+ (turn(a, 1) ^ turn(a, 8) ^ a >> 7) &+ w[i - 7] &+ (turn(b, 19) ^ turn(b, 61) ^ b >> 6)
    }
    var (a, b, c, d, e, f, g, l) = (h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7])
    for i in 0..<80 {
        let one = l &+ (turn(e, 14) ^ turn(e, 18) ^ turn(e, 41)) &+ (e & f ^ ~e & g) &+ cubes[i] &+ w[i]
        let two = (turn(a, 28) ^ turn(a, 34) ^ turn(a, 39)) &+ (a & b ^ a & c ^ b & c)
        (l, g, f, e, d, c, b, a) = (g, f, e, d &+ one, c, b, a, one &+ two)
    }
    for (i, x) in [a, b, c, d, e, f, g, l].enumerated() { h[i] &+= x }
}
public struct SHA512: HashFunction {
    public static var blockByteCount: Int { 128 }
    public static var byteCount: Int { 64 }
    private var blocks = HashBlocks(size: 128), h = roots
    public init() {}
    public mutating func update(bufferPointer: UnsafeRawBufferPointer) {
        blocks.add(bufferPointer) { block512($0, &h) }
    }
    public func finalize() -> SHA512Digest {
        var h = h
        blocks.end(isBigEndian: true) { block512($0, &h) }
        return SHA512Digest(bytes: bytes(h))
    }
}

/// Functions that are no longer safe against someone who wants two texts to have the same hash.
public enum Insecure {
    public struct SHA1: HashFunction {
        public static var blockByteCount: Int { 64 }
        public static var byteCount: Int { 20 }
        private var blocks = HashBlocks(size: 64)
        private var h: [UInt32] = [0x6745_2301, 0xEFCD_AB89, 0x98BA_DCFE, 0x1032_5476, 0xC3D2_E1F0]
        public init() {}
        private static func block(_ block: UnsafeRawBufferPointer, _ h: inout [UInt32]) {
            var w = [UInt32](repeating: 0, count: 80)
            for i in 0..<16 { w[i] = UInt32(bigEndian: block.loadUnaligned(fromByteOffset: i * 4, as: UInt32.self)) }
            func turn(_ x: UInt32, _ n: UInt32) -> UInt32 { x << n | x >> (32 - n) }
            for i in 16..<80 { w[i] = turn(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1) }
            var (a, b, c, d, e) = (h[0], h[1], h[2], h[3], h[4])
            for i in 0..<80 {
                let (f, k): (UInt32, UInt32) =
                    switch i {
                    case 0..<20: (b & c | ~b & d, 0x5A82_7999)
                    case 20..<40: (b ^ c ^ d, 0x6ED9_EBA1)
                    case 40..<60: (b & c | b & d | c & d, 0x8F1B_BCDC)
                    default: (b ^ c ^ d, 0xCA62_C1D6)
                    }
                (e, d, c, b, a) = (d, c, turn(b, 30), a, turn(a, 5) &+ f &+ e &+ k &+ w[i])
            }
            for (i, x) in [a, b, c, d, e].enumerated() { h[i] &+= x }
        }
        public mutating func update(bufferPointer: UnsafeRawBufferPointer) {
            blocks.add(bufferPointer) { Self.block($0, &h) }
        }
        public func finalize() -> SHA1Digest {
            var h = h
            blocks.end(isBigEndian: true) { Self.block($0, &h) }
            return SHA1Digest(bytes: bytes(h))
        }
    }

    public struct MD5: HashFunction {
        public static var blockByteCount: Int { 64 }
        public static var byteCount: Int { 16 }
        private var blocks = HashBlocks(size: 64)
        private var h: [UInt32] = [0x6745_2301, 0xEFCD_AB89, 0x98BA_DCFE, 0x1032_5476]
        private static let sines = (1...64).map { UInt32(abs(sin(Double($0))) * 4_294_967_296) }
        private static let turns: [[UInt32]] = [[7, 12, 17, 22], [5, 9, 14, 20], [4, 11, 16, 23], [6, 10, 15, 21]]
        public init() {}
        private static func block(_ block: UnsafeRawBufferPointer, _ h: inout [UInt32]) {
            var (a, b, c, d) = (h[0], h[1], h[2], h[3])
            for i in 0..<64 {
                let (f, at): (UInt32, Int) =
                    switch i / 16 {
                    case 0: (b & c | ~b & d, i)
                    case 1: (d & b | ~d & c, (5 * i + 1) % 16)
                    case 2: (b ^ c ^ d, (3 * i + 5) % 16)
                    default: (c ^ (b | ~d), 7 * i % 16)
                    }
                let word = UInt32(littleEndian: block.loadUnaligned(fromByteOffset: at * 4, as: UInt32.self))
                let (sum, n) = (a &+ f &+ sines[i] &+ word, turns[i / 16][i % 4])
                (a, d, c, b) = (d, c, b, b &+ (sum << n | sum >> (32 - n)))
            }
            for (i, x) in [a, b, c, d].enumerated() { h[i] &+= x }
        }
        public mutating func update(bufferPointer: UnsafeRawBufferPointer) {
            blocks.add(bufferPointer) { Self.block($0, &h) }
        }
        public func finalize() -> MD5Digest {
            var h = h
            blocks.end(isBigEndian: false) { Self.block($0, &h) }
            return MD5Digest(bytes: bytes(h, isBigEndian: false))
        }
    }

    public struct SHA1Digest: CryptoKitDigest {
        public static var byteCount: Int { 20 }
        let bytes: [UInt8]
        public func withUnsafeBytes<R>(_ f: (UnsafeRawBufferPointer) throws -> R) rethrows -> R {
            try bytes.withUnsafeBytes(f)
        }
        public func makeIterator() -> IndexingIterator<[UInt8]> { bytes.makeIterator() }
        public var description: String { describe("SHA1", bytes) }
    }
    public struct MD5Digest: CryptoKitDigest {
        public static var byteCount: Int { 16 }
        let bytes: [UInt8]
        public func withUnsafeBytes<R>(_ f: (UnsafeRawBufferPointer) throws -> R) rethrows -> R {
            try bytes.withUnsafeBytes(f)
        }
        public func makeIterator() -> IndexingIterator<[UInt8]> { bytes.makeIterator() }
        public var description: String { describe("MD5", bytes) }
    }
}
public struct SHA256Digest: CryptoKitDigest {
    public static var byteCount: Int { 32 }
    let bytes: [UInt8]
    public func withUnsafeBytes<R>(_ f: (UnsafeRawBufferPointer) throws -> R) rethrows -> R {
        try bytes.withUnsafeBytes(f)
    }
    public func makeIterator() -> IndexingIterator<[UInt8]> { bytes.makeIterator() }
    public var description: String { describe("SHA256", bytes) }
}
public struct SHA512Digest: CryptoKitDigest {
    public static var byteCount: Int { 64 }
    let bytes: [UInt8]
    public func withUnsafeBytes<R>(_ f: (UnsafeRawBufferPointer) throws -> R) rethrows -> R {
        try bytes.withUnsafeBytes(f)
    }
    public func makeIterator() -> IndexingIterator<[UInt8]> { bytes.makeIterator() }
    public var description: String { describe("SHA512", bytes) }
}
