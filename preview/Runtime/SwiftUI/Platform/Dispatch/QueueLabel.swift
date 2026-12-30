/// Every queue of a page is the main one.
nonisolated(unsafe) private let mainQueueName = strdup("com.apple.main-thread")!
public func __dispatch_queue_get_label(_ queue: DispatchQueue?) -> UnsafePointer<CChar> { UnsafePointer(mainQueueName) }
