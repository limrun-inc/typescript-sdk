/// The black squares of a QR code, as ISO 18004 lays them out. The text goes in as bytes.
struct QRCode {
    let size: Int
    private var dark: [Bool], fixed: [Bool]
    subscript(x: Int, y: Int) -> Bool { dark[y * size + x] }

    /// How much of the code may be lost.
    enum Level: Int { case l, m, q, h }
    // For each level and version: how many bytes of correction each block has, and how many blocks there are.
    private static let correction: [[Int]] = [
        [
            7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30,
            30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30,
        ],
        [
            10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28,
            28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28,
        ],
        [
            13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30,
            30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30,
        ],
        [
            17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30,
            30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30,
        ],
    ]
    private static let blocks: [[Int]] = [
        [
            1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18,
            19, 19, 20, 21, 22, 24, 25,
        ],
        [
            1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29,
            31, 33, 35, 37, 38, 40, 43, 45, 47, 49,
        ],
        [
            1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40,
            43, 45, 48, 51, 53, 56, 59, 62, 65, 68,
        ],
        [
            1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45,
            48,
            51, 54, 57, 60, 63, 66, 70, 74, 77, 81,
        ],
    ]

    /// Nil if the text is too long for the largest code.
    init?(_ text: [UInt8], _ level: Level) {
        func room(_ version: Int) -> Int {
            Self.modules(version) / 8 - Self.correction[level.rawValue][version - 1]
                * Self.blocks[level.rawValue][
                    version - 1]
        }
        guard let version = (1...40).first(where: { room($0) * 8 >= 4 + ($0 < 10 ? 8 : 16) + text.count * 8 }) else {
            return nil
        }
        size = version * 4 + 17
        dark = Array(repeating: false, count: size * size)
        fixed = dark
        drawFixed(version)
        place(Self.codewords(text, version, level, room(version)))

        // Eight patterns can lie over the text. The one that is easiest to scan stays.
        let plain = dark
        var best: (cost: Int, dark: [Bool])?
        for mask in 0..<8 {
            dark = plain
            cover(mask)
            drawFormat(level, mask)
            let cost = self.cost
            if best.map({ cost < $0.cost }) ?? true { best = (cost, dark) }
        }
        dark = best!.dark
    }

    // MARK: The text

    /// How many squares are left for the text and its correction.
    private static func modules(_ version: Int) -> Int {
        var count = (16 * version + 128) * version + 64
        if version >= 2 {
            let marks = version / 7 + 2
            count -= (25 * marks - 10) * marks - 55
            if version >= 7 { count -= 36 }
        }
        return count
    }
    private static func codewords(_ text: [UInt8], _ version: Int, _ level: Level, _ room: Int) -> [UInt8] {
        var bits: [Bool] = []
        func add(_ value: Int, _ count: Int) { for i in (0..<count).reversed() { bits.append(value >> i & 1 == 1) } }
        add(4, 4)
        add(text.count, version < 10 ? 8 : 16)
        for byte in text { add(Int(byte), 8) }
        add(0, min(4, room * 8 - bits.count))
        add(0, (8 - bits.count % 8) % 8)
        var data = stride(from: 0, to: bits.count, by: 8).map { start in
            bits[start..<start + 8].reduce(UInt8(0)) { $0 << 1 | ($1 ? 1 : 0) }
        }
        for i in 0..<room - data.count { data.append(i % 2 == 0 ? 0xEC : 0x11) }

        let count = blocks[level.rawValue][version - 1]
        let extra = correction[level.rawValue][version - 1]
        let total = modules(version) / 8
        let short = total / count - extra
        let shortCount = count - total % count
        let divisor = Self.divisor(extra)
        var parts: [ArraySlice<UInt8>] = []
        var start = 0
        for i in 0..<count {
            let length = short + (i < shortCount ? 0 : 1)
            parts.append(data[start..<start + length])
            start += length
        }
        let ends = parts.map { remainder($0, divisor) }
        var result: [UInt8] = []
        for i in 0...short { for part in parts where i < part.count { result.append(part[part.startIndex + i]) } }
        for i in 0..<extra { for end in ends { result.append(end[i]) } }
        return result
    }
    private static func times(_ a: UInt8, _ b: UInt8) -> UInt8 {
        var z = 0
        for i in (0..<8).reversed() {
            z = z << 1 ^ (z >> 7) * 0x11D
            z ^= Int(b >> i & 1) * Int(a)
        }
        return UInt8(z)
    }
    private static func divisor(_ degree: Int) -> [UInt8] {
        var result = Array(repeating: UInt8(0), count: degree - 1) + [1]
        var root: UInt8 = 1
        for _ in 0..<degree {
            for j in 0..<degree {
                result[j] = times(result[j], root)
                if j + 1 < degree { result[j] ^= result[j + 1] }
            }
            root = times(root, 2)
        }
        return result
    }
    private static func remainder(_ data: ArraySlice<UInt8>, _ divisor: [UInt8]) -> [UInt8] {
        var result = Array(repeating: UInt8(0), count: divisor.count)
        for byte in data {
            let factor = byte ^ result.removeFirst()
            result.append(0)
            for i in divisor.indices { result[i] ^= times(divisor[i], factor) }
        }
        return result
    }

    // MARK: The squares

    private mutating func set(_ x: Int, _ y: Int, _ isDark: Bool) {
        dark[y * size + x] = isDark
        fixed[y * size + x] = true
    }
    private mutating func drawFixed(_ version: Int) {
        for i in 0..<size {
            set(6, i, i % 2 == 0)
            set(i, 6, i % 2 == 0)
        }
        for (cx, cy) in [(3, 3), (size - 4, 3), (3, size - 4)] {
            for dy in -4...4 {
                for dx in -4...4 where (0..<size) ~= cx + dx && (0..<size) ~= cy + dy {
                    let ring = max(abs(dx), abs(dy))
                    set(cx + dx, cy + dy, ring != 2 && ring != 4)
                }
            }
        }
        if version >= 2 {
            let count = version / 7 + 2
            let step = version == 32 ? 26 : (version * 4 + count * 2 + 1) / (count * 2 - 2) * 2
            let places = [6] + (0..<count - 1).map { size - 7 - $0 * step }.reversed()
            for (i, x) in places.enumerated() {
                for (j, y) in places.enumerated() {
                    if (i, j) == (0, 0) || (i, j) == (0, count - 1) || (i, j) == (count - 1, 0) { continue }
                    for dy in -2...2 { for dx in -2...2 { set(x + dx, y + dy, max(abs(dx), abs(dy)) != 1) } }
                }
            }
        }
        if version >= 7 {
            var rest = version
            for _ in 0..<12 { rest = rest << 1 ^ (rest >> 11) * 0x1F25 }
            let bits = version << 12 | rest
            for i in 0..<18 {
                let (a, b) = (size - 11 + i % 3, i / 3)
                set(a, b, bits >> i & 1 == 1)
                set(b, a, bits >> i & 1 == 1)
            }
        }
        drawFormat(.l, 0)
    }
    private mutating func drawFormat(_ level: Level, _ mask: Int) {
        let data = [1, 0, 3, 2][level.rawValue] << 3 | mask
        var rest = data
        for _ in 0..<10 { rest = rest << 1 ^ (rest >> 9) * 0x537 }
        let bits = (data << 10 | rest) ^ 0x5412
        func bit(_ i: Int) -> Bool { bits >> i & 1 == 1 }
        for i in 0...5 { set(8, i, bit(i)) }
        set(8, 7, bit(6))
        set(8, 8, bit(7))
        set(7, 8, bit(8))
        for i in 9..<15 { set(14 - i, 8, bit(i)) }
        for i in 0..<8 { set(size - 1 - i, 8, bit(i)) }
        for i in 8..<15 { set(8, size - 15 + i, bit(i)) }
        set(8, size - 8, true)
    }
    /// Fills in the text in pairs of columns, up and down, from the right.
    private mutating func place(_ data: [UInt8]) {
        var i = 0
        for column in stride(from: size - 1, through: 1, by: -2) {
            let right = column <= 6 ? column - 1 : column
            for step in 0..<size {
                let y = (right + 1) & 2 == 0 ? size - 1 - step : step
                for x in [right, right - 1] where !fixed[y * size + x] && i < data.count * 8 {
                    dark[y * size + x] = data[i / 8] >> (7 - i % 8) & 1 == 1
                    i += 1
                }
            }
        }
    }
    private mutating func cover(_ mask: Int) {
        for y in 0..<size {
            for x in 0..<size where !fixed[y * size + x] {
                let turns =
                    switch mask {
                    case 0: (x + y) % 2 == 0
                    case 1: y % 2 == 0
                    case 2: x % 3 == 0
                    case 3: (x + y) % 3 == 0
                    case 4: (x / 3 + y / 2) % 2 == 0
                    case 5: x * y % 2 + x * y % 3 == 0
                    case 6: (x * y % 2 + x * y % 3) % 2 == 0
                    default: ((x + y) % 2 + x * y % 3) % 2 == 0
                    }
                if turns { dark[y * size + x].toggle() }
            }
        }
    }
    /// Long runs, blocks, marks that look like a corner, and too much of one color make a code hard to scan.
    private var cost: Int {
        var cost = 0
        let corner = [true, false, true, true, true, false, true]
        let quiet = Array(repeating: false, count: 4)
        for isRow in [true, false] {
            for a in 0..<size {
                let line = (0..<size).map { isRow ? self[$0, a] : self[a, $0] }
                var run = 0
                for b in 0..<size {
                    run = b > 0 && line[b] == line[b - 1] ? run + 1 : 1
                    if run == 5 { cost += 3 } else if run > 5 { cost += 1 }
                    if b + 11 <= size {
                        let part = Array(line[b..<b + 11])
                        if part == corner + quiet || part == quiet + corner { cost += 40 }
                    }
                }
            }
        }
        for y in 0..<size - 1 {
            for x in 0..<size - 1 where self[x, y] == self[x + 1, y] && self[x, y] == self[x, y + 1] {
                if self[x, y] == self[x + 1, y + 1] { cost += 3 }
            }
        }
        let share = dark.count(where: { $0 }) * 20 - size * size * 10
        return cost + abs(share) / (size * size) * 10
    }
}
