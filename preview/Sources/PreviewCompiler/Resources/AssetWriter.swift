import AppKit

/// Copies images, colours and fonts next to the app. The page and the runtime share one list of all of them.
struct AssetWriter {
    private let out: URL
    private let dir: URL
    private let fm = FileManager.default
    private var allColors: [String: Any] = [:]
    private var allImages: [String: Any] = [:]
    private var fonts = ""
    private var n = 0

    init(_ out: URL) throws {
        self.out = out
        dir = out.appendingPathComponent("assets")
        try? fm.removeItem(at: dir)
        try fm.createDirectory(at: dir, withIntermediateDirectories: true)
    }

    /// Browsers cannot make a picture from an SVG that has only a `viewBox`, which is all that Xcode needs.
    /// - Returns: Nil if it has its size already.
    static func sized(_ svg: String, _ size: CGSize) -> String? {
        guard let tag = svg.firstMatch(of: /<svg(?=[\s>])[^>]*>/),
            !tag.0.contains(/\swidth\s*=\s*["'][\d.]+(px|pt)?["']/)
        else { return nil }
        let bare = tag.0.dropFirst(4).replacing(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/, with: "")
        return svg.replacingCharacters(
            in: tag.range, with: "<svg width=\"\(size.width)\" height=\"\(size.height)\"\(bare)")
    }

    func finish() throws {
        try JSONSerialization.data(withJSONObject: ["colors": allColors, "images": allImages], options: [.sortedKeys])
            .write(to: out.appendingPathComponent("assets.json"))
        try fonts.write(to: out.appendingPathComponent("fonts.css"), atomically: true, encoding: .utf8)
    }

    /// Adds what one app or package has and returns Swift for its generated asset symbols.
    /// - Parameter bundle: The name of a package's bundle, or nil for the app's own.
    mutating func add(_ resources: [Resource], bundle: String?, ownColors: Set<String> = []) throws -> String {
        var colors: [String: Any] = [:]
        var images: [String: Any] = [:]
        func size(_ u: URL) -> CGSize {
            if let s = CGImageSourceCreateWithURL(u as CFURL, nil),
                let q = CGImageSourceCopyPropertiesAtIndex(s, 0, nil) as? [CFString: Any],
                let w = q[kCGImagePropertyPixelWidth] as? CGFloat, let h = q[kCGImagePropertyPixelHeight] as? CGFloat
            {
                return CGSize(width: w, height: h)
            }
            return NSImage(contentsOf: u)?.size ?? CGSize(width: 100, height: 100)
        }
        func copy(_ u: URL) throws -> String {
            n += 1
            if ["pdf", "heic"].contains(u.pathExtension.lowercased()), let img = NSImage(contentsOf: u),
                let rep = NSBitmapImageRep(
                    bitmapDataPlanes: nil, pixelsWide: Int(img.size.width * 3), pixelsHigh: Int(img.size.height * 3),
                    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
                    bytesPerRow: 0, bitsPerPixel: 0)
            {
                // Browsers cannot show these formats.
                NSGraphicsContext.saveGraphicsState()
                NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
                img.draw(in: NSRect(x: 0, y: 0, width: img.size.width * 3, height: img.size.height * 3))
                NSGraphicsContext.restoreGraphicsState()
                try rep.representation(using: .png, properties: [:])?.write(to: dir.appendingPathComponent("\(n).png"))
                return "assets/\(n).png"
            }
            let f = "\(n).\(u.pathExtension.lowercased())"
            let place = dir.appendingPathComponent(f)
            if u.pathExtension.lowercased() == "svg", let text = try? String(contentsOf: u, encoding: .utf8),
                let sized = Self.sized(text, size(u))
            {
                try sized.write(to: place, atomically: true, encoding: .utf8)
                return "assets/" + f
            }
            try fm.copyItem(at: u, to: place)
            return "assets/" + f
        }
        func json(_ u: URL) -> [String: Any] {
            (try? Data(contentsOf: u.appendingPathComponent("Contents.json"))).flatMap {
                try? JSONSerialization.jsonObject(with: $0) as? [String: Any]
            } ?? [:]
        }
        func isDark(_ e: [String: Any]) -> Bool {
            (e["appearances"] as? [[String: String]])?.contains { $0["value"] == "dark" } ?? false
        }
        func catalog(_ d: URL, _ prefix: String) throws {
            for u in try fm.contentsOfDirectory(at: d, includingPropertiesForKeys: [.isDirectoryKey]).sorted(by: {
                $0.path < $1.path
            }) where (try? u.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) == true {
                let name = prefix + u.deletingPathExtension().lastPathComponent
                let j = json(u)
                switch u.pathExtension {
                case "colorset":
                    var c: [String: Any] = [:]
                    for e in j["colors"] as? [[String: Any]] ?? [] {
                        let color = e["color"] as? [String: Any]
                        if let system = color?["reference"] as? String { c[isDark(e) ? "dark" : "light"] = system }
                        guard let v = color?["components"] as? [String: String] else { continue }
                        func f(_ k: String) -> Double {
                            let s = v[k] ?? v["white"] ?? "1"
                            return s.hasPrefix("0x")
                                ? Double(Int(s.dropFirst(2), radix: 16) ?? 0) / 255
                                : s.contains(".") || k == "alpha" ? Double(s) ?? 0 : (Double(s) ?? 0) / 255
                        }
                        c[isDark(e) ? "dark" : "light"] = [
                            f("red"), f("green"), f("blue"), v["alpha"] == nil ? 1 : f("alpha"),
                        ]
                    }
                    if c["light"] != nil || c["dark"] != nil {
                        if c["light"] == nil { c["light"] = c["dark"] }
                        colors[name] = c
                    }
                case "imageset":
                    let set = (j["images"] as? [[String: Any]] ?? []).filter { $0["filename"] != nil }
                    func best(_ dark: Bool) -> [String: Any]? {
                        set.filter { isDark($0) == dark }.max {
                            ($0["scale"] as? String ?? "1x") < ($1["scale"] as? String ?? "1x")
                        }
                    }
                    guard let l = best(false) ?? best(true), let f = l["filename"] as? String,
                        fm.fileExists(atPath: u.appendingPathComponent(f).path)
                    else { continue }
                    let z = size(u.appendingPathComponent(f))
                    let k = Double((l["scale"] as? String ?? "1x").dropLast()) ?? 1
                    var e: [String: Any] = [
                        "light": try copy(u.appendingPathComponent(f)), "w": z.width / k, "h": z.height / k,
                        "template": (j["properties"] as? [String: Any])?["template-rendering-intent"] as? String
                            == "template",
                    ]
                    if let d = best(true)?["filename"] as? String { e["dark"] = try copy(u.appendingPathComponent(d)) }
                    images[name] = e
                case "":
                    try catalog(
                        u,
                        (j["properties"] as? [String: Any])?["provides-namespace"] as? Bool == true
                            ? name + "/" : prefix
                    )
                default: continue
                }
            }
        }
        for u in resources.map(\.url) {
            switch u.pathExtension.lowercased() {
            case "xcassets": try catalog(u, "")
            case "png", "jpg", "jpeg", "svg", "pdf", "gif", "webp":
                let z = size(u)
                images[u.deletingPathExtension().lastPathComponent] = [
                    "light": try copy(u), "w": z.width, "h": z.height, "template": false,
                ]
            case "ttf", "otf":
                guard let d = CGDataProvider(url: u as CFURL), let f = CGFont(d) else { continue }
                let file = try copy(u)
                for name in Set(
                    [f.postScriptName as String?, f.fullName as String?, u.deletingPathExtension().lastPathComponent]
                        .compactMap { $0 })
                { fonts += "@font-face{font-family:\"\(name)\";src:url(\(file))}\n" }
            default: continue
            }
        }
        // Packages may use a name that the app uses as well. Assets.name in the runtime makes the same prefix.
        let prefix = bundle.map { $0 + ".bundle:" } ?? ""
        for (name, color) in colors { allColors[prefix + name] = color }
        for (name, image) in images { allImages[prefix + name] = image }
        let owner = bundle == nil ? ".main" : ".module"
        let own: Set<String> = [
            "red", "orange", "yellow", "green", "mint", "teal", "cyan", "blue", "indigo", "purple", "pink", "brown",
            "white", "gray", "black", "clear", "primary", "secondary",
        ]
        var g = "import SwiftUI\nextension ColorResource {\n"
        let cs = colors.keys.sorted().filter { !$0.contains("/") }.map {
            ($0, AssetSymbol.name(for: $0, dropping: "Color"))
        }
        for (n, s) in cs { g += "  static let \(s) = ColorResource(name: \"\(n)\", bundle: \(owner))\n" }
        g += "}\nextension ImageResource {\n"
        // Of `book` and `book-image`, which have the same name in code, the one that is spelled like that gets it.
        var taken: [String: String] = [:]
        for n in images.keys.sorted() where !n.contains("/") {
            let s = AssetSymbol.name(for: n, dropping: "Image")
            if taken[s] == nil || n == s { taken[s] = n }
        }
        for (s, n) in taken.sorted(by: { $0.key < $1.key }) {
            g += "  static let `\(s)` = ImageResource(name: \"\(n)\", bundle: \(owner))\n"
        }
        g += "}\n"
        for (n, s) in cs where !own.contains(s) && !ownColors.contains(s) && s != "accent" {
            g +=
                "extension Color { static var \(s): Color { Color(\"\(n)\", bundle: \(owner)) } }\nextension ShapeStyle where Self == Color { static var \(s): Color { Color(\"\(n)\", bundle: \(owner)) } }\nextension UIColor { static var \(s): UIColor { UIColor(Color(\"\(n)\", bundle: \(owner))) } }\n"
        }
        return g
    }
}
