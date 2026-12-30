public struct CMAcceleration: Sendable { public var x = 0.0, y = 0.0, z = 0.0 }
public struct CMRotationRate: Sendable { public var x = 0.0, y = 0.0, z = 0.0 }
public class CMLogItem: NSObject, @unchecked Sendable { public let timestamp: TimeInterval = 0 }
public final class CMAccelerometerData: CMLogItem, @unchecked Sendable { public let acceleration = CMAcceleration() }
public final class CMGyroData: CMLogItem, @unchecked Sendable { public let rotationRate = CMRotationRate() }
public final class CMAttitude: NSObject, @unchecked Sendable { public let roll = 0.0, pitch = 0.0, yaw = 0.0 }
public final class CMDeviceMotion: CMLogItem, @unchecked Sendable {
    public let attitude = CMAttitude(), rotationRate = CMRotationRate()
    public let gravity = CMAcceleration(), userAcceleration = CMAcceleration(), heading = 0.0
}
public typealias CMAccelerometerHandler = (CMAccelerometerData?, (any Error)?) -> Void
public typealias CMGyroHandler = (CMGyroData?, (any Error)?) -> Void
public typealias CMDeviceMotionHandler = (CMDeviceMotion?, (any Error)?) -> Void

/// Behaves as on a device without sensors, because a computer is not held or turned.
public final class CMMotionManager: NSObject, @unchecked Sendable {
    public var accelerometerUpdateInterval = 0.01, gyroUpdateInterval = 0.01, deviceMotionUpdateInterval = 0.01
    public var isAccelerometerAvailable: Bool { false }
    public var isGyroAvailable: Bool { false }
    public var isDeviceMotionAvailable: Bool { false }
    public var isAccelerometerActive: Bool { false }
    public var isGyroActive: Bool { false }
    public var isDeviceMotionActive: Bool { false }
    public var accelerometerData: CMAccelerometerData? { nil }
    public var gyroData: CMGyroData? { nil }
    public var deviceMotion: CMDeviceMotion? { nil }
    public func startAccelerometerUpdates() {}
    public func startAccelerometerUpdates(
        to queue: OperationQueue, withHandler handler: @escaping CMAccelerometerHandler
    ) {
    }
    public func stopAccelerometerUpdates() {}
    public func startGyroUpdates() {}
    public func startGyroUpdates(to queue: OperationQueue, withHandler handler: @escaping CMGyroHandler) {}
    public func stopGyroUpdates() {}
    public func startDeviceMotionUpdates() {}
    public func startDeviceMotionUpdates(to queue: OperationQueue, withHandler handler: @escaping CMDeviceMotionHandler)
    {}
    public func stopDeviceMotionUpdates() {}
}

public enum CMAuthorizationStatus: Int, Sendable { case notDetermined, restricted, denied, authorized }
public final class CMPedometerData: NSObject, @unchecked Sendable {
    public let startDate = Date(), endDate = Date(), numberOfSteps = NSNumber(value: 0)
    public var distance: NSNumber? { nil }
    public var floorsAscended: NSNumber? { nil }
}
/// Counts no steps. Its handlers are never called, as on a device that cannot count.
public final class CMPedometer: NSObject, @unchecked Sendable {
    public static func isStepCountingAvailable() -> Bool { false }
    public static func isDistanceAvailable() -> Bool { false }
    public static func isFloorCountingAvailable() -> Bool { false }
    public static func authorizationStatus() -> CMAuthorizationStatus { .denied }
    public func startUpdates(from start: Date, withHandler handler: @escaping (CMPedometerData?, (any Error)?) -> Void)
    {}
    public func stopUpdates() {}
    public func queryPedometerData(
        from start: Date, to end: Date, withHandler handler: @escaping (CMPedometerData?, (any Error)?) -> Void
    ) {}
}
