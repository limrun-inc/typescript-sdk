public final class RunLoop: Hashable, @unchecked Sendable {
    public static let main = RunLoop(), current = main
    public struct Mode: Hashable, Sendable, RawRepresentable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public init(_ name: String) { rawValue = name }
        public static let common = Self("kCFRunLoopCommonModes"), `default` = Self("kCFRunLoopDefaultMode"),
            tracking = Self("UITrackingRunLoopMode")
    }
    public static func == (a: RunLoop, b: RunLoop) -> Bool { a === b }
    public func hash(into h: inout Hasher) { h.combine(ObjectIdentifier(self)) }
    public func add(_ t: Timer, forMode m: Mode) { t.start() }
    public func perform(_ f: @escaping () -> Void) { _later(0, f) }
}

open class Operation: NSObject, @unchecked Sendable {
    public enum QueuePriority: Int, Sendable { case veryLow = -8, low = -4, normal = 0, high = 4, veryHigh = 8 }
    open var completionBlock: (() -> Void)?, name: String?, queuePriority = QueuePriority.normal
    open private(set) var isCancelled = false, isFinished = false, isExecuting = false
    private var needed: [Operation] = []
    open var dependencies: [Operation] { needed }
    open func addDependency(_ other: Operation) { needed.append(other) }
    open func removeDependency(_ other: Operation) { needed.removeAll { $0 === other } }
    var isReady: Bool { needed.allSatisfy(\.isFinished) }
    open func main() {}
    open func start() {
        guard !isFinished else { return }
        isExecuting = true
        if !isCancelled { main() }
        isExecuting = false
        isFinished = true
        completionBlock?()
    }
    open func cancel() { isCancelled = true }
}
public final class BlockOperation: Operation, @unchecked Sendable {
    private var blocks: [() -> Void]
    public init(block: @escaping () -> Void) { blocks = [block] }
    public func addExecutionBlock(_ block: @escaping () -> Void) { blocks.append(block) }
    public override func main() { for block in blocks { block() } }
}
public final class OperationQueue: NSObject, @unchecked Sendable {
    public static let main = OperationQueue(), defaultMaxConcurrentOperationCount = -1
    public static var current: OperationQueue? { main }
    public var maxConcurrentOperationCount = -1, name: String?, underlyingQueue: DispatchQueue? = .main
    public var qualityOfService = QualityOfService.default
    public private(set) var operations: [Operation] = []
    public var operationCount: Int { operations.count }
    public var isSuspended = false { didSet { if !isSuspended { _later(0, run) } } }
    public func addOperation(_ f: @escaping () -> Void) { addOperation(BlockOperation(block: f)) }
    public func addOperation(_ operation: Operation) {
        operations.append(operation)
        _later(0, run)
    }
    public func addOperations(_ new: [Operation], waitUntilFinished: Bool) { for one in new { addOperation(one) } }
    public func addBarrierBlock(_ f: @escaping () -> Void) { addOperation(f) }
    public func cancelAllOperations() { for one in operations { one.cancel() } }
    /// The one thread cannot wait, so what is ready runs now.
    public func waitUntilAllOperationsAreFinished() {
        while let next = operations.firstIndex(where: \.isReady) { operations.remove(at: next).start() }
    }
    private func run() {
        guard !isSuspended, let next = operations.firstIndex(where: \.isReady) else { return }
        operations.remove(at: next).start()
        if !operations.isEmpty { _later(0, run) }
    }
}
public enum QualityOfService: Int, Sendable {
    case `default` = -1, background = 9, utility = 17, userInitiated = 25, userInteractive = 33
}
