import Foundation

/// Lets a few tests run at a time, since each has a browser of its own.
actor Turns {
    static let forBrowsers = Turns(limit: max(2, ProcessInfo.processInfo.activeProcessorCount / 2))
    /// The Mac has one video encoder. It fails when many films want it at once, and is no faster with several.
    static let forFilms = Turns(limit: 1)
    private var free: Int
    private var waiting: [CheckedContinuation<Void, Never>] = []

    init(limit: Int) { free = limit }

    nonisolated func run(_ test: () async throws -> Void) async throws {
        await take()
        do {
            try await test()
            await giveBack()
        } catch {
            await giveBack()
            throw error
        }
    }

    private func take() async {
        if free > 0 {
            free -= 1
            return
        }
        await withCheckedContinuation { waiting.append($0) }
    }

    private func giveBack() {
        if waiting.isEmpty { free += 1 } else { waiting.removeFirst().resume() }
    }
}
