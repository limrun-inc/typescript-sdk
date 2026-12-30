import CoreServices
import Foundation

/// Waits, without using the processor, until something below some folders changes.
final class FolderWatcher {
    private let changed = DispatchSemaphore(value: 0)
    private var stream: FSEventStreamRef?

    init(_ folders: [String]) {
        var context = FSEventStreamContext()
        context.info = Unmanaged.passUnretained(changed).toOpaque()
        stream = FSEventStreamCreate(
            nil,
            { _, info, _, _, _, _ in Unmanaged<DispatchSemaphore>.fromOpaque(info!).takeUnretainedValue().signal() },
            &context, folders as CFArray, FSEventStreamEventId(kFSEventStreamEventIdSinceNow), 0.05,
            FSEventStreamCreateFlags(kFSEventStreamCreateFlagNoDefer))
        guard let stream else { return }
        FSEventStreamSetDispatchQueue(stream, DispatchQueue(label: "watcher"))
        FSEventStreamStart(stream)
    }
    deinit {
        guard let stream else { return }
        FSEventStreamStop(stream)
        FSEventStreamInvalidate(stream)
        FSEventStreamRelease(stream)
    }

    func wait() { changed.wait() }
}
