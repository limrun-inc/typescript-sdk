/// Writes a PNG after the published format. Rows are stored as they are, so files are large but quick to make.
enum PNGEncoder {
    private static let table: [UInt32] = (0..<256).map { n in
        (0..<8).reduce(UInt32(n)) { value, _ in value & 1 == 1 ? 0xEDB8_8320 ^ value >> 1 : value >> 1 }
    }
    private static func bytes(_ n: UInt32) -> [UInt8] { [24, 16, 8, 0].map { UInt8(truncatingIfNeeded: n >> $0) } }

    /// - Parameter pixels: As in `Picture.Source.pixels`.
    static func encode(_ pixels: [UInt8], width: Int, height: Int, orientation: Int? = nil) -> Data {
        var out = Data([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
        func chunk(_ name: String, _ body: [UInt8]) {
            let named = Array(name.utf8) + body
            var sum = UInt32.max
            for byte in named { sum = table[Int((sum ^ UInt32(byte)) & 255)] ^ sum >> 8 }
            out.append(contentsOf: bytes(UInt32(body.count)) + named + bytes(~sum))
        }
        chunk("IHDR", bytes(UInt32(width)) + bytes(UInt32(height)) + [8, 6, 0, 0, 0])
        if let orientation {
            // The smallest Exif there is: one entry, big-endian.
            chunk(
                "eXIf",
                [
                    0x4D, 0x4D, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, UInt8(orientation), 0, 0, 0, 0,
                    0, 0,
                ])
        }
        var rows: [UInt8] = []
        rows.reserveCapacity((width * 4 + 1) * height)
        for y in 0..<height {
            rows.append(0)
            rows += pixels[(y * width * 4)..<((y + 1) * width * 4)]
        }
        var packed: [UInt8] = [0x78, 0x01]
        var at = 0
        repeat {
            let count = min(65535, rows.count - at)
            let (low, high) = (UInt8(count & 255), UInt8(count >> 8))
            packed += [at + count == rows.count ? 1 : 0, low, high, ~low, ~high]
            packed += rows[at..<(at + count)]
            at += count
        } while at < rows.count
        var (a, b) = (UInt32(1), UInt32(0))
        for byte in rows {
            a = (a + UInt32(byte)) % 65521
            b = (b + a) % 65521
        }
        chunk("IDAT", packed + bytes(b << 16 | a))
        chunk("IEND", [])
        return out
    }
}
