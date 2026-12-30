/// A kind of file or data, by the names Apple documents for it.
public struct UTType: Hashable, Sendable, Codable, CustomStringConvertible {
    public let identifier: String
    private struct Entry {
        var parents: [String] = [], extensions: [String] = [], mimes: [String] = []
        func values(_ tag: UTTagClass) -> [String] { tag == .mimeType ? mimes : extensions }
    }
    private init(known identifier: String) { self.identifier = identifier }
    public init?(_ identifier: String) {
        guard Self.table[identifier] != nil else { return nil }
        self.identifier = identifier
    }
    /// A type that the app itself declares.
    public init(exportedAs identifier: String, conformingTo parent: UTType? = nil) { self.identifier = identifier }
    public init(importedAs identifier: String, conformingTo parent: UTType? = nil) { self.identifier = identifier }
    public init?(filenameExtension name: String, conformingTo parent: UTType = .data) {
        self.init(tag: name, tagClass: .filenameExtension, conformingTo: parent)
    }
    public init?(mimeType: String, conformingTo parent: UTType = .data) {
        self.init(tag: mimeType, tagClass: .mimeType, conformingTo: parent)
    }
    /// The type that is known for a tag, or else one made up for it, as iOS does.
    public init?(tag: String, tagClass: UTTagClass, conformingTo parent: UTType?) {
        guard !tag.isEmpty else { return nil }
        let tag = tag.lowercased()
        let parent = parent ?? .data
        let found = Self.table.filter { $0.value.values(tagClass).contains(tag) }.keys.sorted()
        let known = found.first { Self(known: $0).conforms(to: parent) }
        identifier = known ?? "dyn.\(parent.identifier)/\(tagClass.rawValue)/\(tag)"
    }

    /// What is known about the type. The name of a made up one says what it was made for.
    private var entry: Entry? {
        guard isDynamic else { return Self.table[identifier] }
        let parts = identifier.dropFirst(4).split(separator: "/", maxSplits: 2).map(String.init)
        return parts[1] == UTTagClass.mimeType.rawValue
            ? Entry(parents: [parts[0]], mimes: [parts[2]]) : Entry(parents: [parts[0]], extensions: [parts[2]])
    }

    public var description: String { identifier }
    public var localizedDescription: String? { isDynamic ? nil : identifier }
    public var preferredFilenameExtension: String? { entry?.extensions.first }
    public var preferredMIMEType: String? { entry?.mimes.first }
    public var tags: [UTTagClass: [String]] {
        [.filenameExtension: entry?.extensions ?? [], .mimeType: entry?.mimes ?? []].filter { !$0.value.isEmpty }
    }
    public var isDynamic: Bool { identifier.hasPrefix("dyn.") }
    public var isDeclared: Bool { Self.table[identifier] != nil }
    public var isPublic: Bool { identifier.hasPrefix("public.") }
    public var supertypes: Set<UTType> {
        let parents = entry?.parents.map { UTType(known: $0) } ?? []
        return parents.reduce(into: Set(parents)) { $0.formUnion($1.supertypes) }
    }
    public func conforms(to other: UTType) -> Bool { self == other || supertypes.contains(other) }
    public func isSupertype(of other: UTType) -> Bool { self != other && other.conforms(to: self) }
    public func isSubtype(of other: UTType) -> Bool { self != other && conforms(to: other) }

    /// What an input in HTML has to know to accept these types. Nothing is anything.
    static func accepted(_ types: [UTType]) -> String {
        if types.contains(where: { [.item, .data, .content].contains($0) }) { return "" }
        let all =
            types + table.keys.map { UTType(known: $0) }.filter { one in types.contains { one.isSubtype(of: $0) } }
        let tags = all.flatMap { type in
            (type.entry?.extensions ?? []).map { "." + $0 } + (type.entry?.mimes ?? [])
        }
        return Set(tags).sorted().joined(separator: ",")
    }

    private static func entry(_ parents: String, _ extensions: String = "", _ mimes: String = "") -> Entry {
        Entry(
            parents: parents.split(separator: " ").map(String.init),
            extensions: extensions.split(separator: " ").map(String.init),
            mimes: mimes.split(separator: " ").map(String.init))
    }
    private static let table: [String: Entry] = [
        "public.item": entry(""), "public.content": entry(""), "public.data": entry("public.item"),
        "public.image": entry("public.data public.content"),
        "public.jpeg": entry("public.image", "jpeg jpg jpe", "image/jpeg"),
        "public.png": entry("public.image", "png", "image/png"),
        "public.tiff": entry("public.image", "tiff tif", "image/tiff"),
        "public.heic": entry("public.heif-standard", "heic", "image/heic"),
        "public.heif": entry("public.heif-standard", "heif", "image/heif"),
        "public.heif-standard": entry("public.image"),
        "public.avif": entry("public.image", "avif", "image/avif"),
        "com.compuserve.gif": entry("public.image", "gif", "image/gif"),
        "org.webmproject.webp": entry("public.image", "webp", "image/webp"),
        "com.microsoft.bmp": entry("public.image", "bmp", "image/bmp"),
        "public.svg-image": entry("public.image public.xml", "svg", "image/svg+xml"),
        "com.apple.live-photo": entry("public.data"),
        "public.audiovisual-content": entry("public.data public.content"),
        "public.movie": entry("public.audiovisual-content"), "public.video": entry("public.movie"),
        "public.audio": entry("public.audiovisual-content"),
        "public.mpeg-4": entry("public.movie", "mp4 mpg4", "video/mp4"),
        "com.apple.quicktime-movie": entry("public.movie", "mov qt", "video/quicktime"),
        "com.apple.m4v-video": entry("public.mpeg-4", "m4v", "video/x-m4v"),
        "org.webmproject.webm": entry("public.movie", "webm", "video/webm"),
        "public.mp3": entry("public.audio", "mp3 mpga", "audio/mpeg audio/mp3"),
        "public.mpeg-4-audio": entry("public.audio", "mp4 mpg4", "audio/mp4"),
        "com.apple.m4a-audio": entry("public.mpeg-4-audio", "m4a", "audio/x-m4a"),
        "com.apple.coreaudio-format": entry("public.audio", "caf"),
        "public.aac-audio": entry("public.audio", "aac adts", "audio/aac"),
        "org.xiph.flac": entry("public.audio", "flac", "audio/flac"),
        "org.xiph.ogg-audio": entry("public.audio", "ogg oga opus", "audio/ogg"),
        "com.microsoft.waveform-audio": entry("public.audio", "wav wave bwf", "audio/vnd.wave audio/wav"),
        "public.aiff-audio": entry("public.audio", "aiff aif", "audio/aiff"),
        "public.text": entry("public.data public.content"),
        "public.plain-text": entry("public.text", "txt text", "text/plain"),
        "public.utf8-plain-text": entry("public.plain-text"), "public.source-code": entry("public.plain-text"),
        "public.swift-source": entry("public.source-code", "swift"),
        "com.netscape.javascript-source": entry("public.source-code", "js jscript javascript mjs", "text/javascript"),
        "public.css": entry("public.text", "css", "text/css"),
        "public.yaml": entry("public.text", "yml yaml", "application/x-yaml"),
        "public.vcard": entry("public.text", "vcf vcard", "text/vcard"),
        "com.apple.ical.ics": entry("public.text", "ics", "text/calendar"),
        "com.apple.property-list": entry("public.data", "plist"),
        "public.font": entry("public.data"),
        "public.truetype-ttf-font": entry("public.font", "ttf", "font/ttf"),
        "public.opentype-font": entry("public.font", "otf", "font/otf"),
        "org.idpf.epub-container": entry("public.data public.content", "epub", "application/epub+zip"),
        "com.pixar.universal-scene-description-mobile": entry(
            "public.data public.content", "usdz", "model/vnd.usdz+zip"),
        "public.html": entry("public.text", "html htm", "text/html"),
        "public.rtf": entry("public.text", "rtf", "text/rtf"),
        "public.xml": entry("public.text", "xml", "application/xml"),
        "public.json": entry("public.text", "json", "application/json"),
        "public.comma-separated-values-text": entry("public.text", "csv", "text/csv"),
        "net.daringfireball.markdown": entry("public.utf8-plain-text", "md markdown", "text/markdown"),
        "com.adobe.pdf": entry("public.data public.content", "pdf", "application/pdf"),
        "public.zip-archive": entry("public.data public.archive", "zip", "application/zip"),
        "public.archive": entry("public.data"),
        "org.gnu.gnu-zip-archive": entry("public.archive", "gz gzip", "application/x-gzip"),
        "public.url": entry("public.data"),
        "public.file-url": entry("public.url"), "public.directory": entry("public.item"),
        "public.folder": entry("public.directory"),
    ]
    public static let item = Self(known: "public.item"), content = Self(known: "public.content"),
        data = Self(known: "public.data"), image = Self(known: "public.image"), jpeg = Self(known: "public.jpeg"),
        png = Self(known: "public.png"), tiff = Self(known: "public.tiff"), gif = Self(known: "com.compuserve.gif"),
        heic = Self(known: "public.heic"), heif = Self(known: "public.heif"),
        webP = Self(known: "org.webmproject.webp"), bmp = Self(known: "com.microsoft.bmp"),
        svg = Self(known: "public.svg-image"), livePhoto = Self(known: "com.apple.live-photo")
    public static let audiovisualContent = Self(known: "public.audiovisual-content"),
        movie = Self(known: "public.movie"), video = Self(known: "public.video"), audio = Self(known: "public.audio"),
        mpeg4Movie = Self(known: "public.mpeg-4"), quickTimeMovie = Self(known: "com.apple.quicktime-movie"),
        mp3 = Self(known: "public.mp3"), mpeg4Audio = Self(known: "public.mpeg-4-audio"),
        wav = Self(known: "com.microsoft.waveform-audio"), aiff = Self(known: "public.aiff-audio")
    public static let text = Self(known: "public.text"), plainText = Self(known: "public.plain-text"),
        utf8PlainText = Self(known: "public.utf8-plain-text"), sourceCode = Self(known: "public.source-code"),
        swiftSource = Self(known: "public.swift-source"), html = Self(known: "public.html"),
        rtf = Self(known: "public.rtf"), xml = Self(known: "public.xml"), json = Self(known: "public.json"),
        commaSeparatedText = Self(known: "public.comma-separated-values-text"),
        javaScript = Self(known: "com.netscape.javascript-source"), css = Self(known: "public.css"),
        yaml = Self(known: "public.yaml"), vCard = Self(known: "public.vcard"),
        propertyList = Self(known: "com.apple.property-list"), font = Self(known: "public.font"),
        epub = Self(known: "org.idpf.epub-container"),
        usdz = Self(known: "com.pixar.universal-scene-description-mobile"),
        gzip = Self(known: "org.gnu.gnu-zip-archive"), pdf = Self(known: "com.adobe.pdf"),
        zip = Self(known: "public.zip-archive"), archive = Self(known: "public.archive"),
        url = Self(known: "public.url"), fileURL = Self(known: "public.file-url"),
        directory = Self(known: "public.directory"), folder = Self(known: "public.folder")
}

public struct UTTagClass: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let filenameExtension = Self(rawValue: "public.filename-extension")
    public static let mimeType = Self(rawValue: "public.mime-type")
}

// The names from before `UTType`.
public let kUTTagClassFilenameExtension: CFString = "public.filename-extension"
public let kUTTagClassMIMEType: CFString = "public.mime-type"
public let kUTTypeItem: CFString = "public.item"
public let kUTTypeData: CFString = "public.data"
public let kUTTypeText: CFString = "public.text"
public let kUTTypePlainText: CFString = "public.plain-text"
public let kUTTypeURL: CFString = "public.url"
public let kUTTypeImage: CFString = "public.image"
public let kUTTypePNG: CFString = "public.png"
public let kUTTypeJPEG: CFString = "public.jpeg"
public let kUTTypeGIF: CFString = "com.compuserve.gif"
public let kUTTypeTIFF: CFString = "public.tiff"
public let kUTTypePDF: CFString = "com.adobe.pdf"
public let kUTTypeMovie: CFString = "public.movie"
public let kUTTypeZipArchive: CFString = "public.zip-archive"
public func UTTypeCreatePreferredIdentifierForTag(_ kind: CFString, _ tag: CFString, _ parent: CFString?)
    -> Unmanaged<CFString>?
{
    let tag = tag as String
    let type = kind == kUTTagClassMIMEType ? UTType(mimeType: tag) : UTType(filenameExtension: tag)
    return type.map { Unmanaged.passRetained($0.identifier as NSString) }
}
public func UTTypeCopyPreferredTagWithClass(_ type: CFString, _ kind: CFString) -> Unmanaged<CFString>? {
    let type = UTType(type as String)
    let tag = kind == kUTTagClassMIMEType ? type?.preferredMIMEType : type?.preferredFilenameExtension
    return tag.map { Unmanaged.passRetained($0 as NSString) }
}
