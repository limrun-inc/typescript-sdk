extension View {
    public func font(_ f: Font?) -> some View {
        env {
            $0.f.font = f
            $0.f.weight = nil
        }
    }

    public func fontWeight(_ w: Font.Weight?) -> some View { env { $0.f.weight = w } }

    public func fontDesign(_ d: Font.Design?) -> some View { env { $0.f.design = d } }

    public func fontWidth(_ w: Font.Width?) -> some View { env { $0.f.width = w } }

    public func bold(_ on: Bool = true) -> some View { env { $0.f.weight = on ? .emphasized : nil } }

    public func italic(_ on: Bool = true) -> some View { env { $0.f.italic = on } }

    public func underline(_ on: Bool = true, pattern: Text.LineStyle.Pattern = .solid, color: Color? = nil) -> some View
    { env { $0.f.underline = on } }

    public func strikethrough(_ on: Bool = true, pattern: Text.LineStyle.Pattern = .solid, color: Color? = nil)
        -> some View
    { env { $0.f.strike = on } }

    public func kerning(_ v: CGFloat) -> some View { env { $0.f.tracking = v } }

    public func tracking(_ v: CGFloat) -> some View { env { $0.f.tracking = v } }

    public func monospacedDigit() -> some View { env { $0.f.monoDigit = true } }

    public func monospaced(_ on: Bool = true) -> some View { env { $0.f.design = on ? .monospaced : nil } }

    public func textCase(_ c: Text.Case?) -> some View { env { $0.f.textCase = c } }

    public func lineLimit(_ n: Int?) -> some View { env { $0.f.lineLimit = n } }

    public func lineLimit(_ n: Int, reservesSpace: Bool) -> some View {
        env {
            $0.f.lineLimit = n
            $0.f.reserveLines = reservesSpace
        }
    }

    public func lineLimit(_ r: ClosedRange<Int>) -> some View { env { $0.f.lineLimit = r.upperBound } }

    public func lineLimit(_ r: PartialRangeFrom<Int>) -> some View { env { $0.f.lineLimit = nil } }

    public func lineLimit(_ r: PartialRangeThrough<Int>) -> some View { env { $0.f.lineLimit = r.upperBound } }

    public func lineHeight(_ height: AttributedString.LineHeight?) -> some View { env { $0.f.lineHeight = height } }

    public func lineSpacing(_ v: CGFloat) -> some View { env { $0.f.lineSpacing = v } }

    public func multilineTextAlignment(_ a: TextAlignment) -> some View { env { $0.f.align = a } }

    public func minimumScaleFactor(_ v: CGFloat) -> some View { env { $0.f.minScale = v } }

    public func truncationMode(_ m: Text.TruncationMode) -> some View { env { $0.f.truncation = m } }

    public func textSelection(_ s: _TextSelection) -> some View { env { $0.f.textSelectable = s == .enabled } }

}
