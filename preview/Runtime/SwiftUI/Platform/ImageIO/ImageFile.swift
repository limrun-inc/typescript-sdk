/// What the start of an image file says about it. The browser decodes the rest. Written after the published formats:
/// PNG, JPEG and Exif, GIF89a, WebP, HEIF and BMP.
struct ImageFile {
    struct Frame {
        /// In seconds, as the file says it.
        var delay: Double
    }
    var type = "", width = 0, height = 0
    var hasAlpha = false
    /// As a camera held it, from 1 to 8.
    var orientation: Int?
    var frames: [Frame] = []
    var loopCount: Int?
    /// Pixels per inch.
    var resolution: (Double, Double)?
    var isProgressive = false, isInterlaced = false
    /// From Exif, by the names that ImageIO has for them.
    var camera: [String: Any] = [:], exif: [String: Any] = [:]
    var depth = 8

    init?(_ data: Data) {
        var bytes = Bytes([UInt8](data))
        if bytes.has("\u{89}PNG", at: 0) {
            type = "public.png"
            readPNG(&bytes)
        } else if bytes.u16(0) == 0xFFD8 {
            type = "public.jpeg"
            readJPEG(&bytes)
        } else if bytes.has("GIF8", at: 0) {
            type = "com.compuserve.gif"
            readGIF(&bytes)
        } else if bytes.has("RIFF", at: 0), bytes.has("WEBP", at: 8) {
            type = "org.webmproject.webp"
            readWebP(&bytes)
        } else if bytes.has("BM", at: 0), bytes.count > 30 {
            type = "com.microsoft.bmp"
            width = Int(Int32(truncatingIfNeeded: bytes.le32(18)))
            height = abs(Int(Int32(truncatingIfNeeded: bytes.le32(22))))
        } else if bytes.has("ftyp", at: 4) {
            guard let type = Self.heifTypes.first(where: { bytes.has($0.0, at: 8) })?.1 else { return nil }
            self.type = type
            readHEIF(&bytes)
        } else {
            return nil
        }
        if frames.isEmpty { frames = [Frame(delay: 0)] }
    }
    private static let heifTypes = [
        ("heic", "public.heic"), ("heix", "public.heic"), ("hevc", "public.heics"), ("mif1", "public.heif"),
        ("msf1", "public.heif"), ("avif", "public.avif"), ("avis", "public.avis"),
    ]

    /// Whether the size is known, which is the first thing that is.
    var isUsable: Bool { width > 0 && height > 0 }

    // MARK: Formats

    private mutating func readPNG(_ b: inout Bytes) {
        guard b.has("IHDR", at: 12) else { return }
        width = b.u32(16)
        height = b.u32(20)
        depth = b.u8(24)
        hasAlpha = b.u8(25) & 4 != 0
        isInterlaced = b.u8(28) == 1
        var at = 8
        while at + 8 <= b.count {
            let length = b.u32(at)
            let start = at + 8
            if b.has("tRNS", at: at + 4) { hasAlpha = true }
            if b.has("acTL", at: at + 4) { loopCount = b.u32(start + 4) }
            if b.has("fcTL", at: at + 4) {
                let below = b.u16(start + 22)
                frames.append(Frame(delay: Double(b.u16(start + 20)) / Double(below == 0 ? 100 : below)))
            }
            if b.has("pHYs", at: at + 4), b.u8(start + 8) == 1 {
                resolution = (Double(b.u32(start)) * 0.0254, Double(b.u32(start + 4)) * 0.0254)
            }
            if b.has("eXIf", at: at + 4) { readExif(b.part(start, length)) }
            if b.has("IEND", at: at + 4) || length < 0 { break }
            at = start + length + 4
        }
    }

    private mutating func readJPEG(_ b: inout Bytes) {
        var at = 2
        while at + 4 <= b.count {
            guard b.u8(at) == 0xFF else { return }
            let marker = b.u8(at + 1)
            if marker == 0xFF {
                at += 1
                continue
            }
            let length = b.u16(at + 2)
            let start = at + 4
            switch marker {
            case 0xC0...0xCF where marker != 0xC4 && marker != 0xC8 && marker != 0xCC:
                depth = b.u8(start)
                height = b.u16(start + 1)
                width = b.u16(start + 3)
                isProgressive = marker == 0xC2
                // Nothing before the picture itself is left to read once its size is known.
                return
            case 0xE0 where b.has("JFIF", at: start) && b.u8(start + 7) > 0:
                let unit = b.u8(start + 7) == 2 ? 2.54 : 1
                resolution = (Double(b.u16(start + 8)) * unit, Double(b.u16(start + 10)) * unit)
            case 0xE1 where b.has("Exif", at: start): readExif(b.part(start + 6, length - 8))
            case 0xD9, 0xDA: return
            default: break
            }
            at += 2 + max(2, length)
        }
    }

    private mutating func readExif(_ data: ArraySlice<UInt8>) {
        var b = Bytes(Array(data))
        b.isLittle = b.has("II", at: 0)
        guard b.isLittle || b.has("MM", at: 0) else { return }
        let names: [Int: String] = [
            0x10F: "Make", 0x110: "Model", 0x112: "Orientation", 0x11A: "XResolution", 0x11B: "YResolution",
            0x128: "ResolutionUnit", 0x131: "Software", 0x132: "DateTime", 0x13B: "Artist", 0x8298: "Copyright",
        ]
        let more: [Int: String] = [
            0x829A: "ExposureTime", 0x829D: "FNumber", 0x9003: "DateTimeOriginal", 0x9004: "DateTimeDigitized",
            0x920A: "FocalLength", 0xA002: "PixelXDimension", 0xA003: "PixelYDimension",
            0xA405: "FocalLenIn35mmFilm", 0xA433: "LensMake", 0xA434: "LensModel",
        ]
        func read(_ at: Int, _ names: [Int: String]) -> (values: [String: Any], next: Int?) {
            var (values, next): ([String: Any], Int?) = ([:], nil)
            guard at > 0, at + 2 <= b.count else { return (values, next) }
            for i in 0..<b.either16(at) {
                let entry = at + 2 + i * 12
                guard entry + 12 <= b.count else { break }
                let (tag, kind, count) = (b.either16(entry), b.either16(entry + 2), b.either32(entry + 4))
                if tag == 0x8769 { next = b.either32(entry + 8) }
                guard let name = names[tag] else { continue }
                switch kind {
                case 2:
                    let start = count > 4 ? b.either32(entry + 8) : entry + 8
                    let text = b.part(start, max(0, count - 1))
                    values[name] = String(decoding: text, as: UTF8.self)
                case 3: values[name] = b.either16(entry + 8)
                case 4: values[name] = b.either32(entry + 8)
                case 5, 10:
                    let start = b.either32(entry + 8)
                    let below = b.either32(start + 4)
                    if below > 0 { values[name] = Double(b.either32(start)) / Double(below) }
                default: break
                }
            }
            return (values, next)
        }
        let (first, next) = read(b.either32(4), names)
        camera = first
        if let next { exif = read(next, more).values }
        if let turned = first["Orientation"] as? Int, 1...8 ~= turned { orientation = turned }
        if let x = first["XResolution"] as? Double, let y = first["YResolution"] as? Double {
            let unit = first["ResolutionUnit"] as? Int == 3 ? 2.54 : 1
            resolution = (x * unit, y * unit)
        }
    }

    private mutating func readGIF(_ b: inout Bytes) {
        width = b.le16(6)
        height = b.le16(8)
        // iOS counts every GIF as one that may be clear.
        hasAlpha = true
        loopCount = 1
        func table(_ flags: Int) -> Int { flags & 0x80 != 0 ? 3 << (flags & 7 + 1) : 0 }
        var at = 13 + table(b.u8(10))
        var delay = 0.0
        func skipBlocks() {
            while at < b.count, b.u8(at) != 0 { at += b.u8(at) + 1 }
            at += 1
        }
        while at < b.count {
            switch b.u8(at) {
            case 0x21:
                if b.u8(at + 1) == 0xF9 { delay = Double(b.le16(at + 4)) / 100 }
                if b.u8(at + 1) == 0xFF, b.has("NETSCAPE", at: at + 3) {
                    // The file counts repetitions, and zero is forever.
                    let count = b.le16(at + 16)
                    loopCount = count == 0 ? 0 : count + 1
                }
                at += 2
                skipBlocks()
            case 0x2C:
                frames.append(Frame(delay: delay))
                at += 10 + table(b.u8(at + 9)) + 1
                skipBlocks()
            default: return
            }
        }
    }

    private mutating func readWebP(_ b: inout Bytes) {
        var at = 12
        while at + 8 <= b.count {
            let length = b.le32(at + 4)
            let start = at + 8
            if b.has("VP8X", at: at) {
                hasAlpha = b.u8(start) & 0x10 != 0
                width = b.le24(start + 4) + 1
                height = b.le24(start + 7) + 1
            } else if b.has("VP8 ", at: at), width == 0 {
                width = b.le16(start + 6) & 0x3FFF
                height = b.le16(start + 8) & 0x3FFF
            } else if b.has("VP8L", at: at), width == 0 {
                let bits = b.le32(start + 1)
                width = bits & 0x3FFF + 1
                height = bits >> 14 & 0x3FFF + 1
                hasAlpha = bits >> 28 & 1 == 1
            } else if b.has("ANIM", at: at) {
                loopCount = b.le16(start + 4)
            } else if b.has("ANMF", at: at) {
                frames.append(Frame(delay: Double(b.le24(start + 12)) / 1000))
            } else if b.has("EXIF", at: at) {
                readExif(b.part(start, length))
            }
            if length < 0 { return }
            at = start + length + length % 2
        }
    }

    /// The largest picture in the file is the one to show. Others are its tiles, its thumbnail or its depth.
    private mutating func readHEIF(_ b: inout Bytes) {
        var at = 8
        let end = min(b.count, 1 << 16) - 16
        while at < end {
            if b.has("ispe", at: at) {
                let size = (b.u32(at + 8), b.u32(at + 12))
                if size.0 * size.1 > width * height { (width, height) = size }
            }
            if b.has("irot", at: at) { orientation = [1, 8, 3, 6][b.u8(at + 4) & 3] }
            if b.has("auxC", at: at) { hasAlpha = hasAlpha || b.has("urn:mpeg:hevc:2015:auxid:1", at: at + 8) }
            at += 1
        }
        if orientation == nil { orientation = 1 }
    }
}

/// Numbers in a file. Whatever is past its end is 0.
private struct Bytes {
    let all: [UInt8]
    /// How `either` reads.
    var isLittle = false
    init(_ all: [UInt8]) { self.all = all }
    var count: Int { all.count }
    func u8(_ at: Int) -> Int { at >= 0 && at < all.count ? Int(all[at]) : 0 }
    func u16(_ at: Int) -> Int { u8(at) << 8 | u8(at + 1) }
    func u32(_ at: Int) -> Int { u16(at) << 16 | u16(at + 2) }
    func le16(_ at: Int) -> Int { u8(at) | u8(at + 1) << 8 }
    func le24(_ at: Int) -> Int { le16(at) | u8(at + 2) << 16 }
    func le32(_ at: Int) -> Int { le16(at) | le16(at + 2) << 16 }
    func either16(_ at: Int) -> Int { isLittle ? le16(at) : u16(at) }
    func either32(_ at: Int) -> Int { isLittle ? le32(at) : u32(at) }
    func has(_ text: String, at: Int) -> Bool {
        var at = at
        for letter in text.unicodeScalars {
            if u8(at) != Int(letter.value) { return false }
            at += 1
        }
        return true
    }
    func part(_ at: Int, _ length: Int) -> ArraySlice<UInt8> {
        guard at >= 0, at < all.count, length > 0 else { return [] }
        return all[at..<min(all.count, at + length)]
    }
}
