nonisolated(unsafe) public let kCTFontAttributeName: CFString = "NSFont"
nonisolated(unsafe) public let kCTForegroundColorAttributeName: CFString = "CTForegroundColor"
nonisolated(unsafe) public let kCTKernAttributeName: CFString = "NSKern"
nonisolated(unsafe) public let kCTTrackingAttributeName: CFString = "CTTracking"
nonisolated(unsafe) public let kCTLigatureAttributeName: CFString = "NSLigature"
nonisolated(unsafe) public let kCTParagraphStyleAttributeName: CFString = "NSParagraphStyle"
nonisolated(unsafe) public let kCTUnderlineStyleAttributeName: CFString = "NSUnderline"
nonisolated(unsafe) public let kCTStrokeWidthAttributeName: CFString = "NSStrokeWidth"
nonisolated(unsafe) public let kCTStrokeColorAttributeName: CFString = "CTStrokeColor"
nonisolated(unsafe) public let kCTBaselineOffsetAttributeName: CFString = "NSBaselineOffset"
nonisolated(unsafe) public let kCTForegroundColorFromContextAttributeName: CFString = "CTForegroundColorFromContext"

public enum CTTextAlignment: UInt8, Sendable {
    case left, right, center, justified, natural
    var alignment: NSTextAlignment {
        switch self {
        case .left: .left
        case .right: .right
        case .center: .center
        case .justified: .justified
        case .natural: .natural
        }
    }
}
public enum CTLineBreakMode: UInt8, Sendable {
    case byWordWrapping, byCharWrapping, byClipping, byTruncatingHead, byTruncatingTail, byTruncatingMiddle
}
public enum CTParagraphStyleSpecifier: UInt32, Sendable {
    case alignment, firstLineHeadIndent, headIndent, tailIndent, tabStops, defaultTabInterval, lineBreakMode,
        lineHeightMultiple, maximumLineHeight, minimumLineHeight, lineSpacing, paragraphSpacing,
        paragraphSpacingBefore, baseWritingDirection, maximumLineSpacing, minimumLineSpacing, lineSpacingAdjustment
}
public struct CTParagraphStyleSetting {
    public var spec: CTParagraphStyleSpecifier, valueSize: Int, value: UnsafeRawPointer
    public init(spec: CTParagraphStyleSpecifier, valueSize: Int, value: UnsafeRawPointer) {
        self.spec = spec
        self.valueSize = valueSize
        self.value = value
    }
}
public typealias CTParagraphStyle = NSParagraphStyle
public func CTParagraphStyleCreate(_ settings: UnsafePointer<CTParagraphStyleSetting>?, _ count: Int)
    -> CTParagraphStyle
{
    let style = NSMutableParagraphStyle()
    for i in 0..<count {
        guard let setting = settings?[i] else { break }
        var number: CGFloat { setting.value.load(as: CGFloat.self) }
        var byte: UInt8 { setting.value.load(as: UInt8.self) }
        switch setting.spec {
        case .alignment: style.alignment = (CTTextAlignment(rawValue: byte) ?? .natural).alignment
        case .lineBreakMode: style.lineBreakMode = NSLineBreakMode(rawValue: Int(byte)) ?? .byWordWrapping
        case .firstLineHeadIndent: style.firstLineHeadIndent = number
        case .headIndent: style.headIndent = number
        case .tailIndent: style.tailIndent = number
        case .lineHeightMultiple: style.lineHeightMultiple = number
        case .maximumLineHeight: style.maximumLineHeight = number
        case .minimumLineHeight: style.minimumLineHeight = number
        case .lineSpacing, .lineSpacingAdjustment, .minimumLineSpacing: style.lineSpacing = number
        case .paragraphSpacing: style.paragraphSpacing = number
        case .paragraphSpacingBefore: style.paragraphSpacingBefore = number
        case .tabStops, .defaultTabInterval, .baseWritingDirection, .maximumLineSpacing: break
        }
    }
    return style
}

// MARK: Lines

public func CTLineCreateWithAttributedString(_ string: CFAttributedString) -> CTLine { .one(string) }
public enum CTLineTruncationType: UInt32, Sendable { case start, end, middle }
/// The token is always an ellipsis.
public func CTLineCreateTruncatedLine(
    _ line: CTLine, _ width: Double, _ type: CTLineTruncationType, _ token: CTLine?
) -> CTLine? { line.truncated(to: width, type == .start ? .head : type == .end ? .tail : .middle) }

@discardableResult public func CTLineGetTypographicBounds(
    _ line: CTLine, _ ascent: UnsafeMutablePointer<CGFloat>?, _ descent: UnsafeMutablePointer<CGFloat>?,
    _ leading: UnsafeMutablePointer<CGFloat>?
) -> Double {
    ascent?.pointee = line.ascent
    descent?.pointee = line.descent
    leading?.pointee = line.leading
    return line.width
}
public struct CTLineBoundsOptions: OptionSet, Sendable {
    public let rawValue: Int
    public init(rawValue: Int) { self.rawValue = rawValue }
    public static let excludeTypographicLeading = Self(rawValue: 1), useHangingPunctuation = Self(rawValue: 4),
        useGlyphPathBounds = Self(rawValue: 8), useOpticalBounds = Self(rawValue: 16)
}
public func CTLineGetBoundsWithOptions(_ line: CTLine, _ options: CTLineBoundsOptions) -> CGRect {
    if options.contains(.useGlyphPathBounds) { return line.ink }
    return CGRect(x: 0, y: -line.descent, width: line.width, height: line.ascent + line.descent)
}
public func CTLineGetImageBounds(_ line: CTLine, _ context: CGContext?) -> CGRect {
    line.ink.offsetBy(dx: context?.textPosition.x ?? 0, dy: context?.textPosition.y ?? 0)
}
public func CTLineGetTrailingWhitespaceWidth(_ line: CTLine) -> Double { line.trailing }
public func CTLineGetStringRange(_ line: CTLine) -> CFRange { CFRangeMake(line.range.location, line.range.length) }
public func CTLineGetGlyphCount(_ line: CTLine) -> CFIndex { line.pieces.reduce(0) { $0 + $1.text.count } }
public func CTLineGetPenOffsetForFlush(_ line: CTLine, _ share: CGFloat, _ width: Double) -> Double {
    max(0, (width - (line.width - line.trailing)) * share)
}
@discardableResult public func CTLineGetOffsetForStringIndex(
    _ line: CTLine, _ index: CFIndex, _ second: UnsafeMutablePointer<CGFloat>?
) -> CGFloat {
    let x = line.offset(of: index)
    second?.pointee = x
    return x
}
public func CTLineGetStringIndexForPosition(_ line: CTLine, _ p: CGPoint) -> CFIndex { line.index(at: p.x) }
/// Starts at the context's text position and leaves it at the end of the line.
public func CTLineDraw(_ line: CTLine, _ context: CGContext) {
    line.draw(in: context, at: context.textPosition, isUp: true)
    context.textPosition.x += line.width
}

// MARK: Runs

public final class CTRun: @unchecked Sendable {
    fileprivate let line: CTLine, piece: CTLine.Piece
    fileprivate init(_ line: CTLine, _ piece: CTLine.Piece) {
        self.line = line
        self.piece = piece
    }
    fileprivate var letters: [Character] { Array(piece.text) }
}
public func CTLineGetGlyphRuns(_ line: CTLine) -> CFArray { line.pieces.map { CTRun(line, $0) } as CFArray }
public func CTRunGetGlyphCount(_ run: CTRun) -> CFIndex { run.letters.count }
public func CTRunGetStringRange(_ run: CTRun) -> CFRange { CFRangeMake(run.piece.start, run.piece.text.utf16.count) }
public func CTRunGetAttributes(_ run: CTRun) -> CFDictionary {
    let attributes = run.line.runs[run.piece.run].attributes
    return Dictionary(uniqueKeysWithValues: attributes.map { ($0.key.rawValue, $0.value) }) as CFDictionary
}
public func CTRunGetTypographicBounds(
    _ run: CTRun, _ range: CFRange, _ ascent: UnsafeMutablePointer<CGFloat>?,
    _ descent: UnsafeMutablePointer<CGFloat>?, _ leading: UnsafeMutablePointer<CGFloat>?
) -> Double {
    let font = run.line.runs[run.piece.run].font
    ascent?.pointee = CTFontGetAscent(font)
    descent?.pointee = CTFontGetDescent(font)
    leading?.pointee = font.leading
    return run.piece.width
}
/// A length of 0 means up to the end.
private func indices(_ run: CTRun, _ range: CFRange) -> Range<Int> {
    range.location..<(range.length == 0 ? run.letters.count : range.location + range.length)
}
private func start(_ run: CTRun, _ index: Int) -> CGFloat {
    run.line.offset(of: run.piece.start + String(run.letters.prefix(index)).utf16.count)
}
public func CTRunGetPositions(_ run: CTRun, _ range: CFRange, _ positions: UnsafeMutablePointer<CGPoint>) {
    for (i, index) in indices(run, range).enumerated() { positions[i] = CGPoint(x: start(run, index), y: 0) }
}
public func CTRunGetAdvances(_ run: CTRun, _ range: CFRange, _ advances: UnsafeMutablePointer<CGSize>) {
    for (i, index) in indices(run, range).enumerated() {
        advances[i] = CGSize(width: start(run, index + 1) - start(run, index), height: 0)
    }
}
public func CTRunGetGlyphs(_ run: CTRun, _ range: CFRange, _ glyphs: UnsafeMutablePointer<CGGlyph>) {
    for (i, index) in indices(run, range).enumerated() { glyphs[i] = String(run.letters[index]).utf16.first! }
}
public func CTRunDraw(_ run: CTRun, _ context: CGContext, _ range: CFRange) {
    run.line.draw(in: context, at: context.textPosition, isUp: true, only: run.piece.run)
}

// MARK: Frames

public final class CTFramesetter: @unchecked Sendable {
    fileprivate let string: NSAttributedString
    fileprivate init(_ string: NSAttributedString) { self.string = NSAttributedString(attributedString: string) }
    fileprivate func layout(_ range: CFRange, width: CGFloat) -> StyledLayout {
        let end = range.length == 0 ? string.length : min(string.length, range.location + range.length)
        let part = end == string.length ? string : string.attributedSubstring(from: NSRange(location: 0, length: end))
        return StyledLayout(part, width: width, isRounded: true, from: range.location)
    }
}
public func CTFramesetterCreateWithAttributedString(_ string: CFAttributedString) -> CTFramesetter { .init(string) }

/// How large a frame has to be. Specs/Platform/CoreText.md has the rule.
public func CTFramesetterSuggestFrameSizeWithConstraints(
    _ setter: CTFramesetter, _ range: CFRange, _ attributes: CFDictionary?, _ limit: CGSize,
    _ fitting: UnsafeMutablePointer<CFRange>?
) -> CGSize {
    let layout = setter.layout(range, width: limit.width)
    let count = layout.bottoms.prefix { $0.rounded(.up) <= limit.height }.count
    let lines = layout.lines.prefix(count).map(\.line)
    fitting?.pointee = CFRangeMake(range.location, lines.last.map { $0.range.upperBound - range.location } ?? 0)
    return CGSize(
        width: lines.map { $0.width - $0.trailing }.max() ?? 0,
        height: count > 0 ? layout.bottoms[count - 1].rounded(.up) : 0)
}

public final class CTFrame: @unchecked Sendable {
    fileprivate let path: CGPath, box: CGRect, lines: [(line: CTLine, origin: CGPoint)], start: Int
    fileprivate init(_ setter: CTFramesetter, _ range: CFRange, _ path: CGPath) {
        self.path = path
        box = path.boundingBox
        start = range.location
        let (layout, height) = (setter.layout(range, width: box.width), box.height)
        let count = layout.bottoms.prefix { $0 <= height }.count
        lines = layout.lines.prefix(count).map { ($0.line, CGPoint(x: $0.x, y: height - $0.baseline)) }
    }
}
/// Text fills the box around the path, whatever its shape.
public func CTFramesetterCreateFrame(
    _ setter: CTFramesetter, _ range: CFRange, _ path: CGPath, _ attributes: CFDictionary?
) -> CTFrame { CTFrame(setter, range, path) }
public func CTFrameGetPath(_ frame: CTFrame) -> CGPath { frame.path }
public func CTFrameGetLines(_ frame: CTFrame) -> CFArray { frame.lines.map(\.line) as CFArray }
/// From the lower left corner of the box around the path.
public func CTFrameGetLineOrigins(_ frame: CTFrame, _ range: CFRange, _ origins: UnsafeMutablePointer<CGPoint>) {
    let end = range.length == 0 ? frame.lines.count : range.location + range.length
    for i in range.location..<end { origins[i - range.location] = frame.lines[i].origin }
}
public func CTFrameGetStringRange(_ frame: CTFrame) -> CFRange { CTFrameGetVisibleStringRange(frame) }
public func CTFrameGetVisibleStringRange(_ frame: CTFrame) -> CFRange {
    CFRangeMake(frame.start, (frame.lines.last?.line.range.upperBound ?? frame.start) - frame.start)
}
public func CTFrameDraw(_ frame: CTFrame, _ context: CGContext) {
    for (line, origin) in frame.lines {
        line.draw(
            in: context, at: CGPoint(x: frame.box.minX + origin.x, y: frame.box.minY + origin.y), isUp: true)
    }
}
