/// How far some work has come. Foundation has none on WebAssembly.
open class Progress: NSObject, @unchecked Sendable {
    public var totalUnitCount: Int64, completedUnitCount: Int64 = 0
    public var localizedDescription: String!, localizedAdditionalDescription: String!
    public var isCancellable = true, isPausable = false, isPaused = false
    public private(set) var isCancelled = false
    public var cancellationHandler: (@Sendable () -> Void)?
    public init(totalUnitCount: Int64) {
        self.totalUnitCount = totalUnitCount
        super.init()
    }
    public convenience override init() { self.init(totalUnitCount: 0) }
    public var isIndeterminate: Bool { totalUnitCount <= 0 }
    public var isFinished: Bool { totalUnitCount > 0 && completedUnitCount >= totalUnitCount }
    public var fractionCompleted: Double { isIndeterminate ? 0 : Double(completedUnitCount) / Double(totalUnitCount) }
    open func cancel() {
        isCancelled = true
        cancellationHandler?()
    }
    open func pause() { isPaused = true }
    open func resume() { isPaused = false }
}
