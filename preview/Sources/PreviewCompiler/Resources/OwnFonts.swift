import CoreText
import Foundation

/// The fonts that an app brings. The page gets one `@font-face` for each file and chooses among them by itself, because
/// browsers choose otherwise than iOS and make up weights that a family does not have: see Specs/Text/OwnFonts.md.
struct OwnFonts {
    private var styles = ""
    private var lines: [String] = []

    /// The fonts in a file. A variable font has one for each of its named instances.
    static func descriptors(_ file: URL) -> [CTFontDescriptor] {
        CTFontManagerCreateFontDescriptorsFromURL(file as CFURL) as? [CTFontDescriptor] ?? []
    }

    /// - Parameter place: Where the page finds the file with these fonts.
    mutating func add(_ descriptors: [CTFontDescriptor], copiedTo place: String) {
        let family = "own " + place
        var weights = "1 1000"
        for descriptor in descriptors {
            // For a size of 1000, as in fonts/ios.txt.
            let font = CTFontCreateWithFontDescriptor(descriptor, 1000, nil)
            let traits = CTFontCopyTraits(font) as NSDictionary
            let weight = traits[kCTFontWeightTrait] as? Double ?? 0
            let kinds = CTFontGetSymbolicTraits(font).rawValue & (1 | 2 | 1024)
            var axis = 400.0
            if let own = Self.weightAxis(font) {
                // Style sheets know weights from 1 to 1000.
                weights = "\(Int(max(1, own.least))) \(Int(max(1, min(1000, own.most.rounded(.up)))))"
                axis = own.value
            }
            let heights = [
                CTFontGetAscent(font), CTFontGetDescent(font), CTFontGetLeading(font), CTFontGetCapHeight(font),
                CTFontGetXHeight(font),
            ]
            let names = [CTFontCopyPostScriptName(font), CTFontCopyFamilyName(font), CTFontCopyFullName(font)]
            lines.append(
                (names.map { $0 as String } + heights.map { String(format: "%.0f", $0) }
                    + ["\(kinds)", "\(weight)", family, "\(Int(min(max(1, axis.rounded()), 1000)))"]).joined(
                        separator: "\t"))
        }
        styles += "@font-face{font-family:\"\(family)\";font-weight:\(weights);src:url(\(place))}\n"
    }
    private static func weightAxis(_ font: CTFont) -> (least: Double, most: Double, value: Double)? {
        let axes = CTFontCopyVariationAxes(font) as? [[CFString: Any]] ?? []
        // The four letters of `wght`.
        let tag = 0x7767_6874
        guard let axis = axes.first(where: { $0[kCTFontVariationAxisIdentifierKey] as? Int == tag }),
            let least = axis[kCTFontVariationAxisMinimumValueKey] as? Double,
            let most = axis[kCTFontVariationAxisMaximumValueKey] as? Double,
            let usual = axis[kCTFontVariationAxisDefaultValueKey] as? Double
        else { return nil }
        return (least, most, (CTFontCopyVariation(font) as? [Int: Double])?[tag] ?? usual)
    }

    func write(to folder: URL) throws {
        try styles.write(to: folder.appendingPathComponent("fonts.css"), atomically: true, encoding: .utf8)
        try lines.joined(separator: "\n").write(
            to: folder.appendingPathComponent("fonts.txt"), atomically: true, encoding: .utf8)
    }
}
