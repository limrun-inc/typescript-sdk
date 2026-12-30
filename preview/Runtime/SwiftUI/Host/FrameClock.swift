import CHost
import Layers

/// Something that draws on its own for every frame, like a Metal view.
@MainActor protocol FrameDrawing: AnyObject {
    var wantsFrame: Bool { get }
    func drawFrame()
    /// Draws again, on a new device.
    func restart()
}

/// Something that is told about every frame, like a display link.
@MainActor protocol FrameFollowing: AnyObject {
    var isPaused: Bool { get }
    func tick()
}

/// Tells what follows the screen when a frame begins.
@MainActor enum FrameClock {
    private static var waiting: [CheckedContinuation<Void, Never>] = []
    private static var drawing: [any FrameDrawing] = []
    /// Whether a frame is beginning and nothing is drawn yet.
    nonisolated(unsafe) private(set) static var isTicking = false
    private static var links: [any FrameFollowing] = []
    static var isAwaited: Bool {
        !waiting.isEmpty || drawing.contains(where: \.wantsFrame) || links.contains { !$0.isPaused }
    }

    /// How much the views that are built again for the next frame move.
    static private(set) var animation = Motion.still
    /// Builds the views again for the next frame. An endless animation does not keep the app from being at rest.
    static func animate(isEndless: Bool) { animation = max(animation, isEndless ? .idle : .moves) }

    /// Lets a task wait for the next frame, so that what it changes is on the screen with it.
    static func nextFrame() async { await withCheckedContinuation { waiting.append($0) } }

    static func add(_ new: any FrameDrawing) { drawing.append(new) }
    static func remove(_ old: any FrameDrawing) { drawing.removeAll { $0 === old } }

    static func follow(_ new: any FrameFollowing) {
        unfollow(new)
        links.append(new)
        wake()
    }
    static func unfollow(_ old: any FrameFollowing) { links.removeAll { $0 === old } }
    static func wake() { host_frame(0) }

    /// Called as a frame begins.
    static func tick() {
        let links = links.filter { !$0.isPaused }
        if waiting.isEmpty, links.isEmpty, animation == .still { return }
        let ready = waiting
        waiting = []
        isTicking = true
        defer { isTicking = false }
        if animation != .still { _invalidate() }
        animation = .still
        for link in links { link.tick() }
        for w in ready { w.resume() }
        pump()
    }
    /// Called when every view has its place in the frame.
    static func draw() { for d in drawing where d.wantsFrame { d.drawFrame() } }
    static func restart() { for d in drawing { d.restart() } }
}
