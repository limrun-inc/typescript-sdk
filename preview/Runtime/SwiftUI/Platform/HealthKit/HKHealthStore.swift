public struct HKError: Error, Hashable, Sendable {
    public enum Code: Int, Sendable {
        case noError, errorHealthDataUnavailable, errorHealthDataRestricted, errorInvalidArgument,
            errorAuthorizationDenied, errorAuthorizationNotDetermined
    }
    public let code: Code
    public init(_ code: Code) { self.code = code }
}

public class HKObjectType: NSObject, @unchecked Sendable {
    public let identifier: String
    init(_ identifier: String) { self.identifier = identifier }
    public static func quantityType(forIdentifier identifier: HKQuantityTypeIdentifier) -> HKQuantityType? {
        HKQuantityType(identifier)
    }
    public static func categoryType(forIdentifier identifier: HKCategoryTypeIdentifier) -> HKCategoryType? {
        HKCategoryType(identifier)
    }
    public static func workoutType() -> HKWorkoutType { HKWorkoutType("HKWorkoutTypeIdentifier") }
}
public class HKSampleType: HKObjectType, @unchecked Sendable {}
public final class HKWorkoutType: HKSampleType, @unchecked Sendable {}
public final class HKQuantityType: HKSampleType, @unchecked Sendable {
    public init(_ identifier: HKQuantityTypeIdentifier) { super.init(identifier.rawValue) }
}
public final class HKCategoryType: HKSampleType, @unchecked Sendable {
    public init(_ identifier: HKCategoryTypeIdentifier) { super.init(identifier.rawValue) }
}
public struct HKQuantityTypeIdentifier: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    private static func named(_ name: String) -> Self { Self(rawValue: "HKQuantityTypeIdentifier" + name) }
    public static let stepCount = named("StepCount"), heartRate = named("HeartRate")
    public static let activeEnergyBurned = named("ActiveEnergyBurned"), bodyMass = named("BodyMass")
    public static let basalEnergyBurned = named("BasalEnergyBurned"), height = named("Height")
    public static let distanceWalkingRunning = named("DistanceWalkingRunning")
    public static let distanceCycling = named("DistanceCycling"), flightsClimbed = named("FlightsClimbed")
    public static let appleExerciseTime = named("AppleExerciseTime"), dietaryWater = named("DietaryWater")
    public static let dietaryEnergyConsumed = named("DietaryEnergyConsumed")
    public static let workoutEffortScore = named("WorkoutEffortScore"),
        estimatedWorkoutEffortScore = named("EstimatedWorkoutEffortScore")
    public static let restingHeartRate = named("RestingHeartRate"), oxygenSaturation = named("OxygenSaturation")
    public static let heartRateVariabilitySDNN = named("HeartRateVariabilitySDNN"), vo2Max = named("VO2Max")
}
public struct HKCategoryTypeIdentifier: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let sleepAnalysis = Self(rawValue: "HKCategoryTypeIdentifierSleepAnalysis")
    public static let mindfulSession = Self(rawValue: "HKCategoryTypeIdentifierMindfulSession")
}

public final class HKUnit: NSObject, @unchecked Sendable {
    public let unitString: String
    public init(from text: String) { unitString = text }
    public static func count() -> HKUnit { HKUnit(from: "count") }
    public static func appleEffortScore() -> HKUnit { HKUnit(from: "appleEffortScore") }
    public static func minute() -> HKUnit { HKUnit(from: "min") }
    public static func hour() -> HKUnit { HKUnit(from: "hr") }
    public static func second() -> HKUnit { HKUnit(from: "s") }
    public static func meter() -> HKUnit { HKUnit(from: "m") }
    public static func meterUnit(with prefix: HKMetricPrefix) -> HKUnit { HKUnit(from: "\(prefix)m") }
    public static func mile() -> HKUnit { HKUnit(from: "mi") }
    public static func gramUnit(with prefix: HKMetricPrefix) -> HKUnit { HKUnit(from: "\(prefix)g") }
    public static func pound() -> HKUnit { HKUnit(from: "lb") }
    public static func kilocalorie() -> HKUnit { HKUnit(from: "kcal") }
    public static func liter() -> HKUnit { HKUnit(from: "L") }
    public static func literUnit(with prefix: HKMetricPrefix) -> HKUnit { HKUnit(from: "\(prefix)L") }
    public static func percent() -> HKUnit { HKUnit(from: "%") }
    public func unitDivided(by unit: HKUnit) -> HKUnit { HKUnit(from: unitString + "/" + unit.unitString) }
}
public enum HKMetricPrefix: Int, Sendable { case none, milli, centi, deci, kilo }
public final class HKQuantity: NSObject, @unchecked Sendable {
    private let value: Double
    public init(unit: HKUnit, doubleValue: Double) { value = doubleValue }
    public func doubleValue(for unit: HKUnit) -> Double { value }
}
public class HKSample: NSObject, @unchecked Sendable {
    public let uuid = UUID(), startDate: Date, endDate: Date
    init(_ start: Date, _ end: Date) { (startDate, endDate) = (start, end) }
}
public final class HKQuantitySample: HKSample, @unchecked Sendable {
    public let quantity: HKQuantity, quantityType: HKQuantityType
    public init(type: HKQuantityType, quantity: HKQuantity, start: Date, end: Date) {
        (self.quantity, quantityType) = (quantity, type)
        super.init(start, end)
    }
}
public final class HKCategorySample: HKSample, @unchecked Sendable {
    public let value: Int, categoryType: HKCategoryType
    public init(type: HKCategoryType, value: Int, start: Date, end: Date) {
        (self.value, categoryType) = (value, type)
        super.init(start, end)
    }
}

public struct HKStatisticsOptions: OptionSet, Sendable {
    public let rawValue: UInt
    public init(rawValue: UInt) { self.rawValue = rawValue }
    public static let separateBySource = Self(rawValue: 1), discreteAverage = Self(rawValue: 2)
    public static let discreteMin = Self(rawValue: 4), discreteMax = Self(rawValue: 8)
    public static let cumulativeSum = Self(rawValue: 16), mostRecent = Self(rawValue: 32)
}
public final class HKStatistics: NSObject, @unchecked Sendable {
    public let startDate = Date(), endDate = Date()
    public func sumQuantity() -> HKQuantity? { nil }
    public func averageQuantity() -> HKQuantity? { nil }
    public func minimumQuantity() -> HKQuantity? { nil }
    public func maximumQuantity() -> HKQuantity? { nil }
    public func mostRecentQuantity() -> HKQuantity? { nil }
}
public struct HKQueryOptions: OptionSet, Sendable {
    public let rawValue: UInt
    public init(rawValue: UInt) { self.rawValue = rawValue }
    public static let strictStartDate = Self(rawValue: 1), strictEndDate = Self(rawValue: 2)
}
public let HKObjectQueryNoLimit = 0
public let HKSampleSortIdentifierStartDate = "startDate"
public let HKSampleSortIdentifierEndDate = "endDate"
public class HKQuery: NSObject, @unchecked Sendable {
    /// Tells the app that there is no health data.
    var fail: () -> Void = {}
    public static func predicateForSamples(
        withStart start: Date?, end: Date?, options: HKQueryOptions = []
    ) -> NSPredicate { NSPredicate(value: true) }
}
public final class HKSampleQuery: HKQuery, @unchecked Sendable {
    public init(
        sampleType: HKSampleType, predicate: NSPredicate?, limit: Int, sortDescriptors: [NSSortDescriptor]?,
        resultsHandler: @escaping (HKSampleQuery, [HKSample]?, (any Error)?) -> Void
    ) {
        super.init()
        fail = { [unowned self] in resultsHandler(self, nil, HKError(.errorHealthDataUnavailable)) }
    }
}
public final class HKStatisticsQuery: HKQuery, @unchecked Sendable {
    public init(
        quantityType: HKQuantityType, quantitySamplePredicate: NSPredicate?, options: HKStatisticsOptions = [],
        completionHandler: @escaping (HKStatisticsQuery, HKStatistics?, (any Error)?) -> Void
    ) {
        super.init()
        fail = { [unowned self] in completionHandler(self, nil, HKError(.errorHealthDataUnavailable)) }
    }
}

public enum HKAuthorizationStatus: Int, Sendable { case notDetermined, sharingDenied, sharingAuthorized }
/// Behaves as on an iPad without the Health app, which has no health data to share.
public final class HKHealthStore: NSObject, @unchecked Sendable {
    public static func isHealthDataAvailable() -> Bool { false }
    public func authorizationStatus(for type: HKObjectType) -> HKAuthorizationStatus { .notDetermined }
    public func requestAuthorization(toShare: Set<HKSampleType>, read: Set<HKObjectType>) async throws {
        throw HKError(.errorHealthDataUnavailable)
    }
    public func requestAuthorization(
        toShare: Set<HKSampleType>?, read: Set<HKObjectType>?, completion: @escaping (Bool, (any Error)?) -> Void
    ) { _later(0) { completion(false, HKError(.errorHealthDataUnavailable)) } }
    public func execute(_ query: HKQuery) { _later(0) { query.fail() } }
    public func stop(_ query: HKQuery) {}
    public func save(_ sample: HKSample) async throws { throw HKError(.errorHealthDataUnavailable) }
    public func save(_ sample: HKSample, withCompletion completion: @escaping (Bool, (any Error)?) -> Void) {
        _later(0) { completion(false, HKError(.errorHealthDataUnavailable)) }
    }
}
