/// Where UIKit draws: the last one is the current one.
nonisolated(unsafe) private var contexts: [CGContext] = []

public func UIGraphicsGetCurrentContext() -> CGContext? { contexts.last }
public func UIGraphicsPushContext(_ context: CGContext) { contexts.append(context) }
public func UIGraphicsPopContext() { _ = contexts.popLast() }

/// A scale of 0 takes the screen's.
public func UIGraphicsBeginImageContextWithOptions(_ size: CGSize, _ opaque: Bool, _ scale: CGFloat) {
    contexts.append(CGContext(size: size, scale: scale == 0 ? 3 : scale))
}
public func UIGraphicsBeginImageContext(_ size: CGSize) { UIGraphicsBeginImageContextWithOptions(size, false, 1) }
public func UIGraphicsGetImageFromCurrentImageContext() -> UIImage? {
    guard let context = contexts.last, let image = context.makeImage() else { return nil }
    return UIImage(cgImage: image, scale: CGFloat(context.width) / max(1, context.size.width), orientation: .up)
}
public func UIGraphicsEndImageContext() { UIGraphicsPopContext() }

public func UIRectFill(_ rect: CGRect) { contexts.last?.fill(rect) }
public func UIRectFrame(_ rect: CGRect) { contexts.last?.stroke(rect.insetBy(dx: 0.5, dy: 0.5), width: 1) }
public func UIRectClip(_ rect: CGRect) { contexts.last?.clip(to: rect) }

public final class UIGraphicsImageRendererFormat: NSObject, @unchecked Sendable {
    public enum Range: Int, Sendable { case unspecified = -1, automatic, extended, standard }
    public var scale: CGFloat = 3, opaque = false, preferredRange = Range.automatic
    public static func `default`() -> UIGraphicsImageRendererFormat { .init() }
    public static func preferred() -> UIGraphicsImageRendererFormat { .init() }
    public convenience init(for traits: UITraitCollection) { self.init() }
}

public final class UIGraphicsImageRendererContext: NSObject {
    public let cgContext: CGContext, format: UIGraphicsImageRendererFormat
    init(_ context: CGContext, _ format: UIGraphicsImageRendererFormat) {
        cgContext = context
        self.format = format
    }
    public var currentImage: UIImage {
        UIImage(cgImage: cgContext.makeImage()!, scale: format.scale, orientation: .up)
    }
    public func fill(_ rect: CGRect) { cgContext.fill(rect) }
    public func fill(_ rect: CGRect, blendMode: CGBlendMode) {
        cgContext.saveGState()
        cgContext.setBlendMode(blendMode)
        cgContext.fill(rect)
        cgContext.restoreGState()
    }
    public func stroke(_ rect: CGRect) { cgContext.stroke(rect.insetBy(dx: 0.5, dy: 0.5), width: 1) }
    public func clip(to rect: CGRect) { cgContext.clip(to: rect) }
}

public func UIImageWriteToSavedPhotosAlbum(
    _ image: UIImage, _ target: Any?, _ selector: Selector?, _ context: UnsafeMutableRawPointer?
) { Host.warn("Pictures cannot be saved to Photos yet") }

extension UIView {
    @discardableResult public func drawHierarchy(in rect: CGRect, afterScreenUpdates: Bool) -> Bool {
        Host.warn("Views cannot be drawn into pictures yet")
        return false
    }
}

public final class UIGraphicsImageRenderer: NSObject {
    private let bounds: CGRect
    public let format: UIGraphicsImageRendererFormat
    public init(bounds: CGRect, format: UIGraphicsImageRendererFormat) {
        self.bounds = bounds
        self.format = format
    }
    public convenience init(bounds: CGRect) { self.init(bounds: bounds, format: .init()) }
    public convenience init(size: CGSize) { self.init(size: size, format: .init()) }
    public convenience init(size: CGSize, format: UIGraphicsImageRendererFormat) {
        self.init(bounds: CGRect(origin: .zero, size: size), format: format)
    }
    public func image(actions: (UIGraphicsImageRendererContext) -> Void) -> UIImage {
        let context = CGContext(size: bounds.size, scale: format.scale)
        if format.opaque {
            context.setFillColor(gray: 0, alpha: 1)
            context.fill(CGRect(origin: .zero, size: bounds.size))
        }
        if bounds.origin != .zero { context.translateBy(x: -bounds.minX, y: -bounds.minY) }
        let made = UIGraphicsImageRendererContext(context, format)
        UIGraphicsPushContext(context)
        actions(made)
        UIGraphicsPopContext()
        return made.currentImage
    }
    public func pngData(actions: (UIGraphicsImageRendererContext) -> Void) -> Data {
        image(actions: actions).pngData() ?? Data()
    }
    public func jpegData(
        withCompressionQuality quality: CGFloat, actions: (UIGraphicsImageRendererContext) -> Void
    ) -> Data { image(actions: actions).jpegData(compressionQuality: quality) ?? Data() }
}

extension UIColor {
    public convenience init(cgColor: CGColor) { self.init(Color(cgColor)) }
    /// As the color looks in the appearance of now.
    public var cgColor: CGColor { CGColor(color.rgba(currentTraits)) }
    public func setFill() { contexts.last?.setFillColor(cgColor) }
    public func setStroke() { contexts.last?.setStrokeColor(cgColor) }
    public func set() {
        setFill()
        setStroke()
    }
    @discardableResult public func getHue(
        _ hue: UnsafeMutablePointer<CGFloat>?, saturation: UnsafeMutablePointer<CGFloat>?,
        brightness: UnsafeMutablePointer<CGFloat>?, alpha: UnsafeMutablePointer<CGFloat>?
    ) -> Bool {
        let c = cgColor.rgba
        let top = max(c.r, c.g, c.b)
        let range = top - min(c.r, c.g, c.b)
        var turn: CGFloat = 0
        if range > 0 {
            if top == c.r {
                turn = (c.g - c.b) / range
            } else if top == c.g {
                turn = (c.b - c.r) / range + 2
            } else {
                turn = (c.r - c.g) / range + 4
            }
        }
        hue?.pointee = (turn < 0 ? turn + 6 : turn) / 6
        saturation?.pointee = top > 0 ? range / top : 0
        brightness?.pointee = top
        alpha?.pointee = c.a
        return true
    }
    @discardableResult public func getRed(
        _ red: UnsafeMutablePointer<CGFloat>?, green: UnsafeMutablePointer<CGFloat>?,
        blue: UnsafeMutablePointer<CGFloat>?, alpha: UnsafeMutablePointer<CGFloat>?
    ) -> Bool {
        let c = cgColor.rgba
        red?.pointee = c.r
        green?.pointee = c.g
        blue?.pointee = c.b
        alpha?.pointee = c.a
        return true
    }
}

public struct UIRectCorner: OptionSet, Sendable {
    public let rawValue: UInt
    public init(rawValue: UInt) { self.rawValue = rawValue }
    public static let topLeft = Self(rawValue: 1), topRight = Self(rawValue: 2), bottomLeft = Self(rawValue: 4),
        bottomRight = Self(rawValue: 8), allCorners = Self(rawValue: .max)
}

open class UIBezierPath: NSObject {
    private var path = CGMutablePath()
    public var cgPath: CGPath {
        get { path }
        set { path = newValue.mutableCopy()! }
    }
    public var lineWidth: CGFloat = 1, lineCapStyle = CGLineCap.butt, lineJoinStyle = CGLineJoin.miter,
        miterLimit: CGFloat = 10, usesEvenOddFillRule = false
    private var dash: (CGFloat, [CGFloat]) = (0, [])
    public override init() { super.init() }
    public convenience init(cgPath: CGPath) {
        self.init()
        self.cgPath = cgPath
    }
    public convenience init(rect: CGRect) {
        self.init()
        path.addRect(rect)
    }
    public convenience init(ovalIn rect: CGRect) {
        self.init()
        path.addEllipse(in: rect)
    }
    public convenience init(roundedRect rect: CGRect, cornerRadius: CGFloat) {
        self.init()
        path.addRoundedRect(in: rect, cornerWidth: cornerRadius, cornerHeight: cornerRadius)
    }
    public convenience init(roundedRect rect: CGRect, byRoundingCorners corners: UIRectCorner, cornerRadii: CGSize) {
        var made = Path()
        made.corners(
            rect,
            [.topLeft, .topRight, .bottomRight, .bottomLeft].map { corners.contains($0) ? cornerRadii.width : 0 })
        self.init(cgPath: CGPath(made))
    }
    public convenience init(
        arcCenter center: CGPoint, radius: CGFloat, startAngle: CGFloat, endAngle: CGFloat, clockwise: Bool
    ) {
        self.init()
        addArc(withCenter: center, radius: radius, startAngle: startAngle, endAngle: endAngle, clockwise: clockwise)
    }
    public var isEmpty: Bool { path.isEmpty }
    public var bounds: CGRect { path.boundingBoxOfPath }
    public var currentPoint: CGPoint { path.currentPoint }
    public func contains(_ p: CGPoint) -> Bool { path.contains(p, using: usesEvenOddFillRule ? .evenOdd : .winding) }
    public func move(to p: CGPoint) { path.move(to: p) }
    public func addLine(to p: CGPoint) { path.addLine(to: p) }
    public func addCurve(to p: CGPoint, controlPoint1 a: CGPoint, controlPoint2 b: CGPoint) {
        path.addCurve(to: p, control1: a, control2: b)
    }
    public func addQuadCurve(to p: CGPoint, controlPoint: CGPoint) { path.addQuadCurve(to: p, control: controlPoint) }
    /// Clockwise as seen, with y going down, which is the other way around for a `CGPath`.
    public func addArc(
        withCenter center: CGPoint, radius: CGFloat, startAngle: CGFloat, endAngle: CGFloat, clockwise: Bool
    ) {
        path.addArc(
            center: center, radius: radius, startAngle: startAngle, endAngle: endAngle, clockwise: !clockwise)
    }
    public func close() { path.closeSubpath() }
    public func removeAllPoints() { path = CGMutablePath() }
    public func append(_ other: UIBezierPath) { path.addPath(other.path) }
    public func apply(_ t: CGAffineTransform) { path = CGMutablePath(path.path.applying(t)) }
    public func setLineDash(_ pattern: UnsafePointer<CGFloat>?, count: Int, phase: CGFloat) {
        dash = (phase, (0..<count).compactMap { pattern?[$0] })
    }
    public func fill() {
        contexts.last?.addPath(path)
        contexts.last?.fillPath(using: usesEvenOddFillRule ? .evenOdd : .winding)
    }
    public func stroke() {
        guard let context = contexts.last else { return }
        context.saveGState()
        context.setLineWidth(lineWidth)
        context.setLineCap(lineCapStyle)
        context.setLineJoin(lineJoinStyle)
        context.setLineDash(phase: dash.0, lengths: dash.1)
        context.addPath(path)
        context.strokePath()
        context.restoreGState()
    }
    public func addClip() {
        contexts.last?.addPath(path)
        contexts.last?.clip(using: usesEvenOddFillRule ? .evenOdd : .winding)
    }
}
extension Path { public init(_ path: UIBezierPath) { self = path.cgPath.path } }
