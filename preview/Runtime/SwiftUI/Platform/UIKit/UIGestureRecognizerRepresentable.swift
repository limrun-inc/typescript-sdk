/// Puts a gesture recognizer from UIKit on a view of SwiftUI's.
@MainActor @preconcurrency public protocol UIGestureRecognizerRepresentable: Gesture where Value == Void {
    associatedtype UIGestureRecognizerType: UIGestureRecognizer
    associatedtype Coordinator = Void
    typealias Context = UIGestureRecognizerRepresentableContext<Self>
    typealias CoordinateSpaceConverter = UIGestureRecognizerRepresentableCoordinateSpaceConverter

    func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator
    func makeUIGestureRecognizer(context: Context) -> UIGestureRecognizerType
    func updateUIGestureRecognizer(_ recognizer: UIGestureRecognizerType, context: Context)
    func handleUIGestureRecognizerAction(_ recognizer: UIGestureRecognizerType, context: Context)
}

@MainActor public struct UIGestureRecognizerRepresentableContext<Representable: UIGestureRecognizerRepresentable> {
    public let coordinator: Representable.Coordinator
    public let converter: UIGestureRecognizerRepresentableCoordinateSpaceConverter
}
@MainActor public struct UIGestureRecognizerRepresentableCoordinateSpaceConverter {
    weak var recognizer: UIGestureRecognizer?
    /// Places are always given in the view that has the gesture.
    public func location(in space: some CoordinateSpaceProtocol) -> CGPoint { recognizer?.location(in: nil) ?? .zero }
    public var localLocation: CGPoint { location(in: .local) }
    public var localTranslation: CGPoint? { (recognizer as? UIPanGestureRecognizer)?.translation(in: nil) }
    public var localVelocity: CGPoint? { (recognizer as? UIPanGestureRecognizer)?.velocity(in: nil) }
}

extension UIGestureRecognizerRepresentable where Coordinator == Void {
    public func makeCoordinator(converter: CoordinateSpaceConverter) {}
}
extension UIGestureRecognizerRepresentable {
    public func updateUIGestureRecognizer(_ recognizer: UIGestureRecognizerType, context: Context) {}
    public func handleUIGestureRecognizerAction(_ recognizer: UIGestureRecognizerType, context: Context) {}

    /// The recognizer is made again with every render, as SwiftUI's own gestures are.
    public func _specs(_ change: @escaping (Void) -> Void, _ end: @escaping (Void) -> Void) -> _GestureSpecs {
        let coordinator = makeCoordinator(converter: CoordinateSpaceConverter())
        let recognizer = makeUIGestureRecognizer(
            context: Context(coordinator: coordinator, converter: CoordinateSpaceConverter()))
        let context = Context(coordinator: coordinator, converter: CoordinateSpaceConverter(recognizer: recognizer))
        updateUIGestureRecognizer(recognizer, context: context)
        guard recognizer.isEnabled, let spec = recognizer.spec else { return _GestureSpecs(a: []) }
        recognizer.reported = { [unowned recognizer] in
            handleUIGestureRecognizerAction(recognizer, context: context)
            if recognizer.state == .ended { end(()) } else { change(()) }
        }
        // The page's gesture keeps the recognizer, which only refers back weakly.
        let kept = GestureSpec(
            spec.k, { value in withExtendedLifetime((recognizer, coordinator)) { spec.changed(value) } },
            { value in withExtendedLifetime((recognizer, coordinator)) { spec.ended(value) } })
        return _GestureSpecs(a: [kept])
    }
}
