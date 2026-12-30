/// Writes a baseline JPEG after ITU-T T.81, with the tables from its annex K and all three parts at full size.
struct JPEGEncoder {
    private var out: [UInt8] = [], bits: UInt32 = 0, count = 0

    private static let zigzag: [Int] = {
        // Diagonals, each in the other direction than the one before.
        (0..<15).flatMap { sum -> [Int] in
            let cells = (0..<8).filter { 0..<8 ~= sum - $0 }.map { $0 * 8 + sum - $0 }
            return sum % 2 == 0 ? cells.reversed() : cells
        }
    }()
    private static let light: [Int] = [
        16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29,
        51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121,
        120, 101, 72, 92, 95, 98, 112, 100, 103, 99,
    ]
    private static let color: [Int] =
        [
            17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99,
            99,
            99, 99, 99, 99,
        ] + Array(repeating: 99, count: 32)

    /// How many codes have each length, and what they stand for.
    private static let dcCounts: [UInt8] = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0]
    private static let dcValues = Array(UInt8(0)...11)
    private static let acCounts: [UInt8] = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7D]
    private static let acValues: [UInt8] = {
        let start: [UInt8] = [
            0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71,
            0x14, 0x32, 0x81, 0x91, 0xA1, 0x08, 0x23, 0x42, 0xB1, 0xC1, 0x15, 0x52, 0xD1, 0xF0, 0x24, 0x33, 0x62, 0x72,
            0x82,
        ]
        // The rest are all others in order.
        let all = (0..<16).flatMap { run in (1...10).map { UInt8(run << 4 | $0) } }
        return start + all.filter { !start.contains($0) }
    }()
    private typealias Code = (bits: UInt32, length: Int)
    private static func codes(_ counts: [UInt8], _ values: [UInt8]) -> [Code] {
        var (codes, code, at) = ([Code](repeating: (0, 0), count: 256), UInt32(0), 0)
        for (length, count) in counts.enumerated() {
            for _ in 0..<count {
                codes[Int(values[at])] = (code, length + 1)
                code += 1
                at += 1
            }
            code <<= 1
        }
        return codes
    }
    private static let dcCodes = codes(dcCounts, dcValues), acCodes = codes(acCounts, acValues)
    private static let waves: [Float] = (0..<64).map { i in
        let (u, x) = (i / 8, i % 8)
        return Float((u == 0 ? 0.5.squareRoot() : 1) / 2 * cos(Double((2 * x + 1) * u) * .pi / 16))
    }

    /// - Parameter quality: From 0 to 1.
    static func encode(_ pixels: [UInt8], width: Int, height: Int, quality: Double, orientation: Int? = nil) -> Data {
        var encoder = JPEGEncoder()
        encoder.write(pixels, width, height, quality, orientation)
        return Data(encoder.out)
    }

    private mutating func segment(_ marker: UInt8, _ body: [UInt8]) {
        out += [0xFF, marker, UInt8((body.count + 2) >> 8), UInt8((body.count + 2) & 255)] + body
    }
    private mutating func write(_ code: UInt32, _ length: Int) {
        bits = bits << UInt32(length) | code
        count += length
        while count >= 8 {
            let byte = UInt8(truncatingIfNeeded: bits >> UInt32(count - 8))
            out.append(byte)
            if byte == 0xFF { out.append(0) }
            count -= 8
        }
        bits &= (1 << UInt32(count)) - 1
    }
    /// A number as its size and then its bits.
    private mutating func write(_ value: Int, _ codes: [Code], run: Int = 0) {
        let length = Int.bitWidth - abs(value).leadingZeroBitCount
        let code = codes[run << 4 | length]
        write(code.bits, code.length)
        if length > 0 { write(UInt32(value > 0 ? value : value + 1 << length - 1), length) }
    }

    private mutating func write(
        _ pixels: [UInt8], _ width: Int, _ height: Int, _ quality: Double, _ orientation: Int?
    ) {
        let percent = max(1, min(100, quality * 100))
        let scale = percent < 50 ? 5000 / percent : 200 - percent * 2
        let tables = [Self.light, Self.color].map { $0.map { max(1, min(255, Int((Double($0) * scale + 50) / 100))) } }
        out = [0xFF, 0xD8]
        segment(0xE0, Array("JFIF\0".utf8) + [1, 1, 0, 0, 72, 0, 72, 0, 0])
        if let orientation {
            segment(
                0xE1,
                Array("Exif\0\0".utf8) + [
                    0x4D, 0x4D, 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, UInt8(orientation), 0, 0, 0, 0,
                    0, 0,
                ])
        }
        for (i, table) in tables.enumerated() { segment(0xDB, [UInt8(i)] + Self.zigzag.map { UInt8(table[$0]) }) }
        segment(
            0xC0,
            [8, UInt8(height >> 8), UInt8(height & 255), UInt8(width >> 8), UInt8(width & 255), 3]
                + [1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1])
        for id in [UInt8(0), 1] {
            segment(0xC4, [id] + Self.dcCounts + Self.dcValues)
            segment(0xC4, [0x10 | id] + Self.acCounts + Self.acValues)
        }
        segment(0xDA, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0])

        var last = [0, 0, 0]
        var block = [Float](repeating: 0, count: 192)
        for top in stride(from: 0, to: height, by: 8) {
            for left in stride(from: 0, to: width, by: 8) {
                for i in 0..<64 {
                    let at = (min(height - 1, top + i / 8) * width + min(width - 1, left + i % 8)) * 4
                    // A JPEG has no opacity. iOS puts white behind.
                    let alpha = Float(pixels[at + 3]) / 255
                    let (r, g, b) = (
                        Float(pixels[at]) * alpha + 255 * (1 - alpha),
                        Float(pixels[at + 1]) * alpha + 255 * (1 - alpha),
                        Float(pixels[at + 2]) * alpha + 255 * (1 - alpha)
                    )
                    block[i] = 0.299 * r + 0.587 * g + 0.114 * b - 128
                    block[64 + i] = -0.168736 * r - 0.331264 * g + 0.5 * b
                    block[128 + i] = 0.5 * r - 0.418688 * g - 0.081312 * b
                }
                for part in 0..<3 {
                    write(Array(block[(part * 64)..<(part * 64 + 64)]), tables[min(part, 1)], &last[part])
                }
            }
        }
        if count > 0 { write((1 << UInt32(8 - count)) - 1, 8 - count) }
        out += [0xFF, 0xD9]
    }

    private mutating func write(_ block: [Float], _ table: [Int], _ last: inout Int) {
        var (rows, result) = ([Float](repeating: 0, count: 64), [Float](repeating: 0, count: 64))
        for y in 0..<8 {
            for u in 0..<8 {
                var sum: Float = 0
                for x in 0..<8 { sum += block[y * 8 + x] * Self.waves[u * 8 + x] }
                rows[y * 8 + u] = sum
            }
        }
        for v in 0..<8 {
            for u in 0..<8 {
                var sum: Float = 0
                for y in 0..<8 { sum += rows[y * 8 + u] * Self.waves[v * 8 + y] }
                result[v * 8 + u] = sum
            }
        }
        let values = Self.zigzag.map { Int((result[$0] / Float(table[$0])).rounded()) }
        write(values[0] - last, Self.dcCodes)
        last = values[0]
        var run = 0
        for value in values.dropFirst() {
            if value == 0 {
                run += 1
                continue
            }
            while run > 15 {
                write(Self.acCodes[0xF0].bits, Self.acCodes[0xF0].length)
                run -= 16
            }
            write(value, Self.acCodes, run: run)
            run = 0
        }
        if run > 0 { write(Self.acCodes[0].bits, Self.acCodes[0].length) }
    }
}
