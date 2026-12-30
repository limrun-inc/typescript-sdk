public enum CGPDFBox: Int32, Sendable { case mediaBox, cropBox, bleedBox, trimBox, artBox }
/// Browsers can show a PDF but not draw one into a picture, so opening one always fails.
public final class CGPDFDocument: @unchecked Sendable {
    public init?(_ provider: CGDataProvider) {
        Host.warn("PDF files cannot be drawn in the preview")
        return nil
    }
    public convenience init?(_ url: CFURL) {
        guard let provider = CGDataProvider(url: url) else { return nil }
        self.init(provider)
    }
    public var numberOfPages: Int { 0 }
    public var isUnlocked: Bool { true }
    public func page(at number: Int) -> CGPDFPage? { nil }
}
public final class CGPDFPage: @unchecked Sendable {
    private init() {}
    public var pageNumber: Int { 0 }
    public var rotationAngle: Int32 { 0 }
    public func getBoxRect(_ box: CGPDFBox) -> CGRect { .zero }
    public func getDrawingTransform(_ box: CGPDFBox, rect: CGRect, rotate: Int32, preserveAspectRatio: Bool)
        -> CGAffineTransform
    { .identity }
}
extension CGContext { public func drawPDFPage(_ page: CGPDFPage) {} }
