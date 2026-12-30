public struct TapGesture: Gesture {
    public typealias Body = Never
    let n: Int
    public init(count: Int = 1) { n = count }
    public func _specs(_ c: @escaping (Void) -> Void, _ e: @escaping (Void) -> Void) -> _GestureSpecs {
        .init(a: [GestureSpec(.tap(n), { _ in }, { _ in e(()) })])
    }
}

public struct SpatialTapGesture: Gesture {
    public typealias Body = Never
    public struct Value: Equatable, Sendable { public var location: CGPoint }
    let n: Int, space: CoordinateSpace
    public init(count: Int = 1, coordinateSpace: CoordinateSpace = .local) {
        n = count
        space = coordinateSpace
    }
    public init(count: Int = 1, coordinateSpace: some CoordinateSpaceProtocol) {
        self.init(count: count, coordinateSpace: coordinateSpace.coordinateSpace)
    }
    public func _specs(_ c: @escaping (Value) -> Void, _ e: @escaping (Value) -> Void) -> _GestureSpecs {
        .init(a: [GestureSpec(.tap(n), in: space, { _ in }, { e(Value(location: $0.location)) })])
    }
}

public struct LongPressGesture: Gesture {
    public typealias Body = Never
    let d: Double, m: CGFloat
    public init(minimumDuration: Double = 0.5, maximumDistance: CGFloat = 10) {
        d = minimumDuration
        m = maximumDistance
    }
    public func _specs(_ c: @escaping (Bool) -> Void, _ e: @escaping (Bool) -> Void) -> _GestureSpecs {
        .init(a: [GestureSpec(.long(d, m), { _ in c(true) }, { _ in e(true) })])
    }
}

public struct DragGesture: Gesture {
    public typealias Body = Never
    public struct Value: Equatable, Sendable {
        public var time = Date(), location = CGPoint.zero, startLocation = CGPoint.zero, velocity = CGSize.zero
        public var translation: CGSize {
            CGSize(width: location.x - startLocation.x, height: location.y - startLocation.y)
        }
        public var predictedEndTranslation: CGSize {
            CGSize(
                width: translation.width + velocity.width * 0.25, height: translation.height + velocity.height * 0.25)
        }
        public var predictedEndLocation: CGPoint {
            CGPoint(
                x: startLocation.x + predictedEndTranslation.width, y: startLocation.y + predictedEndTranslation.height)
        }
    }
    let d: CGFloat, space: CoordinateSpace
    public init(minimumDistance: CGFloat = 10, coordinateSpace: CoordinateSpace = .local) {
        d = minimumDistance
        space = coordinateSpace
    }
    public init(minimumDistance: CGFloat = 10, coordinateSpace: some CoordinateSpaceProtocol) {
        self.init(minimumDistance: minimumDistance, coordinateSpace: coordinateSpace.coordinateSpace)
    }
    public func _specs(_ c: @escaping (Value) -> Void, _ e: @escaping (Value) -> Void) -> _GestureSpecs {
        .init(a: [GestureSpec(.drag(d), in: space, { c(Value($0)) }, { e(Value($0)) })])
    }
}

extension DragGesture.Value {
    init(_ touch: GestureSpec.Touch) {
        self.init(location: touch.location, startLocation: touch.start, velocity: touch.velocity)
    }
}

public struct MagnifyGesture: Gesture {
    public typealias Body = Never
    public struct Value: Equatable, Sendable {
        public var time = Date(), magnification: CGFloat = 1, velocity: CGFloat = 0, startAnchor = UnitPoint.center,
            startLocation = CGPoint.zero
    }
    public var minimumScaleDelta: CGFloat
    public init(minimumScaleDelta: CGFloat = 0.01) { self.minimumScaleDelta = minimumScaleDelta }
    public func _specs(_ c: @escaping (Value) -> Void, _ e: @escaping (Value) -> Void) -> _GestureSpecs {
        func value(_ t: GestureSpec.Touch) -> Value {
            Value(magnification: t.scale, velocity: t.scaleSpeed, startAnchor: t.anchor, startLocation: t.start)
        }
        return .init(a: [GestureSpec(.magnify(minimumScaleDelta), { c(value($0)) }, { e(value($0)) })])
    }
}

public struct MagnificationGesture: Gesture {
    public typealias Body = Never
    public var minimumScaleDelta: CGFloat
    public init(minimumScaleDelta: CGFloat = 0.01) { self.minimumScaleDelta = minimumScaleDelta }
    public func _specs(_ c: @escaping (CGFloat) -> Void, _ e: @escaping (CGFloat) -> Void) -> _GestureSpecs {
        .init(a: [GestureSpec(.magnify(minimumScaleDelta), { c($0.scale) }, { e($0.scale) })])
    }
}

public struct RotateGesture: Gesture {
    public typealias Body = Never
    public struct Value: Equatable, Sendable {
        public var time = Date(), rotation = Angle.zero, velocity = Angle.zero, startAnchor = UnitPoint.center,
            startLocation = CGPoint.zero
    }
    public var minimumAngleDelta: Angle
    public init(minimumAngleDelta: Angle = .degrees(1)) { self.minimumAngleDelta = minimumAngleDelta }
    public func _specs(_ c: @escaping (Value) -> Void, _ e: @escaping (Value) -> Void) -> _GestureSpecs {
        func value(_ t: GestureSpec.Touch) -> Value {
            Value(rotation: t.angle, velocity: t.angleSpeed, startAnchor: t.anchor, startLocation: t.start)
        }
        return .init(a: [GestureSpec(.rotate(minimumAngleDelta.radians), { c(value($0)) }, { e(value($0)) })])
    }
}

public struct RotationGesture: Gesture {
    public typealias Body = Never
    public var minimumAngleDelta: Angle
    public init(minimumAngleDelta: Angle = .degrees(1)) { self.minimumAngleDelta = minimumAngleDelta }
    public func _specs(_ c: @escaping (Angle) -> Void, _ e: @escaping (Angle) -> Void) -> _GestureSpecs {
        .init(a: [GestureSpec(.rotate(minimumAngleDelta.radians), { c($0.angle) }, { e($0.angle) })])
    }
}
