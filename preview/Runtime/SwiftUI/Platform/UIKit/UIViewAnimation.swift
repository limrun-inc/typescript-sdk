extension UIView {
    public struct AnimationOptions: OptionSet, Sendable {
        public let rawValue: UInt
        public init(rawValue: UInt) { self.rawValue = rawValue }
        public static let layoutSubviews = Self(rawValue: 1), allowUserInteraction = Self(rawValue: 2),
            beginFromCurrentState = Self(rawValue: 4), `repeat` = Self(rawValue: 8), autoreverse = Self(rawValue: 16),
            overrideInheritedDuration = Self(rawValue: 32), overrideInheritedCurve = Self(rawValue: 64),
            allowAnimatedContent = Self(rawValue: 128), showHideTransitionViews = Self(rawValue: 256),
            overrideInheritedOptions = Self(rawValue: 512)
        public static let curveEaseInOut: Self = [], curveEaseIn = Self(rawValue: 1 << 16),
            curveEaseOut = Self(rawValue: 2 << 16), curveLinear = Self(rawValue: 3 << 16)
        // The preview fades for all of these.
        public static let transitionFlipFromLeft = Self(rawValue: 1 << 20),
            transitionFlipFromRight = Self(rawValue: 2 << 20), transitionCurlUp = Self(rawValue: 3 << 20),
            transitionCurlDown = Self(rawValue: 4 << 20), transitionCrossDissolve = Self(rawValue: 5 << 20),
            transitionFlipFromTop = Self(rawValue: 6 << 20), transitionFlipFromBottom = Self(rawValue: 7 << 20)
        func animation(_ seconds: Double, delay: Double) -> Animation {
            let curves: [Animation] = [
                .easeInOut(duration: seconds), .easeIn(duration: seconds), .easeOut(duration: seconds),
                .linear(duration: seconds),
            ]
            let one = curves[Int(rawValue >> 16) & 3].delay(delay)
            return contains(.repeat) ? one.repeatForever(autoreverses: contains(.autoreverse)) : one
        }
    }

    private static func run(_ animation: Animation, _ body: () -> Void, _ completion: ((Bool) -> Void)?) {
        withAnimation(animation) {
            body()
            SwiftUI._viewChanged()
        } completion: {
            completion?(true)
        }
    }
    public static func animate(
        withDuration seconds: TimeInterval, delay: TimeInterval = 0, options: AnimationOptions = [],
        animations: @escaping () -> Void, completion: ((Bool) -> Void)? = nil
    ) { run(options.animation(seconds, delay: delay), animations, completion) }
    public static func animate(
        withDuration seconds: TimeInterval, delay: TimeInterval, usingSpringWithDamping damping: CGFloat,
        initialSpringVelocity: CGFloat, options: AnimationOptions = [], animations: @escaping () -> Void,
        completion: ((Bool) -> Void)? = nil
    ) { run(.spring(response: seconds * 0.6, dampingFraction: Double(damping)).delay(delay), animations, completion) }
    public static func transition(
        with view: UIView, duration: TimeInterval, options: AnimationOptions = [], animations: (() -> Void)?,
        completion: ((Bool) -> Void)? = nil
    ) { run(options.animation(duration, delay: 0), animations ?? {}, completion) }
    public static func performWithoutAnimation(_ body: () -> Void) { withAnimation(nil, body) }
    public static var areAnimationsEnabled: Bool { true }
    public static func setAnimationsEnabled(_ on: Bool) {}
}
