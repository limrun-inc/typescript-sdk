import Foundation
import Graphics
import Layers

public struct CAGradientLayerType: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let axial = Self(rawValue: "axial"), radial = Self(rawValue: "radial"),
        conic = Self(rawValue: "conic")
}

open class CAGradientLayer: CALayer, @unchecked Sendable {
    /// `CGColor`s.
    open var colors: [Any]? { didSet { _viewChanged() } }
    open var locations: [NSNumber]? { didSet { _viewChanged() } }
    open var startPoint = CGPoint(x: 0.5, y: 0) { didSet { _viewChanged(from: oldValue, to: startPoint) } }
    open var endPoint = CGPoint(x: 0.5, y: 1) { didSet { _viewChanged(from: oldValue, to: endPoint) } }
    open var type = CAGradientLayerType.axial { didSet { _viewChanged(from: oldValue, to: type) } }

    override var pictures: [(Contents, CGRect)] {
        let colors = (colors ?? []).compactMap { $0 as? CGColor }
        guard !colors.isEmpty else { return [] }
        let stops = colors.enumerated().map { i, color in
            let even = Double(i) / Double(max(1, colors.count - 1))
            return GradientFill.Stop(color.rgba, locations.flatMap { i < $0.count ? $0[i].doubleValue : nil } ?? even)
        }
        let kind: GradientFill.Kind
        switch type {
        case .radial: kind = .elliptical(startPoint, 0, abs(endPoint.x - startPoint.x))
        case .conic:
            let start = Double(atan2(endPoint.y - startPoint.y, endPoint.x - startPoint.x))
            kind = .angular(startPoint, start, start + 2 * .pi)
        default: kind = .linear(startPoint, endPoint)
        }
        return [(.fill(silhouette, .gradient(GradientFill(kind, stops))), bounds)]
    }
}

public struct CAShapeLayerLineCap: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let butt = Self(rawValue: "butt"), round = Self(rawValue: "round"), square = Self(rawValue: "square")
}
public struct CAShapeLayerLineJoin: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let miter = Self(rawValue: "miter"), round = Self(rawValue: "round"),
        bevel = Self(rawValue: "bevel")
}
public struct CAShapeLayerFillRule: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let nonZero = Self(rawValue: "non-zero"), evenOdd = Self(rawValue: "even-odd")
}

/// Shows a path. The path may go past the layer, which often has no size at all.
open class CAShapeLayer: CALayer, @unchecked Sendable {
    open var path: CGPath? { didSet { _viewChanged() } }
    open var fillColor: CGColor? = CGColor(red: 0, green: 0, blue: 0, alpha: 1) { didSet { _viewChanged() } }
    open var strokeColor: CGColor? { didSet { _viewChanged() } }
    open var fillRule = CAShapeLayerFillRule.nonZero { didSet { _viewChanged(from: oldValue, to: fillRule) } }
    open var lineWidth: CGFloat = 1 { didSet { _viewChanged(from: oldValue, to: lineWidth) } }
    open var strokeStart: CGFloat = 0 { didSet { _viewChanged(from: oldValue, to: strokeStart) } }
    open var strokeEnd: CGFloat = 1 { didSet { _viewChanged(from: oldValue, to: strokeEnd) } }
    open var lineCap = CAShapeLayerLineCap.butt { didSet { _viewChanged(from: oldValue, to: lineCap) } }
    open var lineJoin = CAShapeLayerLineJoin.miter { didSet { _viewChanged(from: oldValue, to: lineJoin) } }
    open var lineDashPattern: [NSNumber]? { didSet { _viewChanged() } }
    open var lineDashPhase: CGFloat = 0 { didSet { _viewChanged(from: oldValue, to: lineDashPhase) } }

    override var silhouette: Silhouette {
        path.map { .outline($0.path.outline, evenOdd: fillRule == .evenOdd) } ?? super.silhouette
    }
    override var pictures: [(Contents, CGRect)] {
        guard let path = path?.path, !path.isEmpty else { return [] }
        let box = path.boundingRect
        let shape = Silhouette.outline(
            path.offsetBy(dx: -box.minX, dy: -box.minY).outline, evenOdd: fillRule == .evenOdd)
        var all: [(Contents, CGRect)] = []
        if let fillColor { all.append((.fill(shape, .color(fillColor.rgba)), box)) }
        if let strokeColor, lineWidth > 0 {
            var line = Stroke(width: lineWidth)
            line.cap = lineCap == .round ? .round : lineCap == .square ? .square : .butt
            line.join = lineJoin == .round ? .round : lineJoin == .bevel ? .bevel : .miter
            line.dash = (lineDashPattern ?? []).map { CGFloat($0.doubleValue) }
            (line.phase, line.start, line.end) = (lineDashPhase, Double(strokeStart), Double(strokeEnd))
            all.append((.stroke(shape, .color(strokeColor.rgba), line), box))
        }
        return all
    }
    override func animatable(_ name: String?) -> (get: () -> CGFloat, set: (CGFloat) -> Void)? {
        switch name {
        case "strokeStart": ({ self.strokeStart }, { self.strokeStart = $0 })
        case "strokeEnd": ({ self.strokeEnd }, { self.strokeEnd = $0 })
        default: super.animatable(name)
        }
    }
}
