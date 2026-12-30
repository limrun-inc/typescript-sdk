public enum HKWorkoutActivityType: UInt, Sendable {
    case archery = 2, badminton = 4, baseball, basketball, bowling, boxing, climbing, cricket, crossTraining,
        cycling = 13, dance, elliptical = 16, fencing = 18, functionalStrengthTraining = 20, golf, gymnastics,
        hiking = 24, hockey, martialArts = 28, mindAndBody, rowing = 35, rugby, running, sailing, skatingSports,
        soccer = 41, softball, squash, stairClimbing, surfingSports, swimming, tableTennis, tennis, trackAndField,
        traditionalStrengthTraining, volleyball, walking, waterFitness, wrestling = 56, yoga, barre, coreTraining,
        crossCountrySkiing, downhillSkiing, flexibility, highIntensityIntervalTraining, jumpRope, kickboxing, pilates,
        snowboarding, stairs, stepTraining, wheelchairWalkPace, wheelchairRunPace, taiChi, mixedCardio, handCycling,
        cardioDance = 77, socialDance, pickleball, cooldown, other = 3000
}
public enum HKWorkoutSessionLocationType: Int, Sendable { case unknown = 1, indoor, outdoor }
public final class HKWorkoutConfiguration: NSObject, @unchecked Sendable {
    public var activityType = HKWorkoutActivityType.other, locationType = HKWorkoutSessionLocationType.unknown
}
/// Nothing here can be recorded, so no app ever gets one.
public final class HKWorkout: HKSample, @unchecked Sendable {
    public let workoutActivityType = HKWorkoutActivityType.other
    public var duration: TimeInterval { endDate.timeIntervalSince(startDate) }
    public func statistics(for type: HKQuantityType) -> HKStatistics? { nil }
}
public final class HKWorkoutActivity: NSObject, @unchecked Sendable { override init() {} }

public enum HKWorkoutSessionState: Int, Sendable { case notStarted = 1, running, ended, paused, prepared, stopped }
public protocol HKWorkoutSessionDelegate: AnyObject {
    func workoutSession(
        _ session: HKWorkoutSession, didChangeTo state: HKWorkoutSessionState, from old: HKWorkoutSessionState,
        date: Date)
    func workoutSession(_ session: HKWorkoutSession, didFailWithError error: any Error)
}
public final class HKWorkoutSession: NSObject, @unchecked Sendable {
    public weak var delegate: (any HKWorkoutSessionDelegate)?
    public let state = HKWorkoutSessionState.notStarted, startDate: Date? = nil, endDate: Date? = nil
    public let workoutConfiguration: HKWorkoutConfiguration
    public init(healthStore: HKHealthStore, configuration: HKWorkoutConfiguration) throws {
        workoutConfiguration = configuration
        super.init()
        throw HKError(.errorHealthDataUnavailable)
    }
    public func associatedWorkoutBuilder() -> HKLiveWorkoutBuilder {
        HKLiveWorkoutBuilder(healthStore: HKHealthStore(), configuration: workoutConfiguration, device: nil)
    }
    public func prepare() {}
    public func startActivity(with date: Date?) {}
    public func stopActivity(with date: Date?) {}
    public func pause() {}
    public func resume() {}
    public func end() {}
}
public final class HKDevice: NSObject, @unchecked Sendable {}
public class HKWorkoutBuilder: NSObject, @unchecked Sendable {
    public init(healthStore: HKHealthStore, configuration: HKWorkoutConfiguration, device: HKDevice?) {}
    public func beginCollection(at start: Date) async throws { throw HKError(.errorHealthDataUnavailable) }
    public func endCollection(at end: Date) async throws { throw HKError(.errorHealthDataUnavailable) }
    public func finishWorkout() async throws -> HKWorkout? { throw HKError(.errorHealthDataUnavailable) }
    public func addSamples(_ samples: [HKSample]) async throws { throw HKError(.errorHealthDataUnavailable) }
    public func discardWorkout() {}
    public func statistics(for type: HKQuantityType) -> HKStatistics? { nil }
}
public final class HKLiveWorkoutDataSource: NSObject, @unchecked Sendable {
    public init(healthStore: HKHealthStore, workoutConfiguration: HKWorkoutConfiguration?) {}
    public func enableCollection(for type: HKQuantityType, predicate: NSPredicate?) {}
}
public final class HKLiveWorkoutBuilder: HKWorkoutBuilder, @unchecked Sendable {
    public var dataSource: HKLiveWorkoutDataSource?, shouldCollectWorkoutEvents = false
    public var elapsedTime: TimeInterval { 0 }
}
extension HKHealthStore {
    @discardableResult public func relateWorkoutEffortSample(
        _ sample: HKSample, with workout: HKWorkout, activity: HKWorkoutActivity?
    ) async throws -> Bool { throw HKError(.errorHealthDataUnavailable) }
}
extension HKQuery {
    public static func predicateForObject(with id: UUID) -> NSPredicate { NSPredicate(value: false) }
    public static func predicateForObjects(from workout: HKWorkout) -> NSPredicate { NSPredicate(value: false) }
    public static func predicateForWorkoutEffortSamplesRelated(
        workout: HKWorkout, activity: HKWorkoutActivity?
    ) -> NSPredicate { NSPredicate(value: false) }
    public static func predicateForWorkouts(with type: HKWorkoutActivityType) -> NSPredicate {
        NSPredicate(value: false)
    }
}
