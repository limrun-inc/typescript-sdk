import CHost

nonisolated(unsafe) var _dirty = false

nonisolated(unsafe) var _frameRequested = false

nonisolated(unsafe) var _pendingAnimation: Animation?

nonisolated(unsafe) var _currentAnimation: Animation?

/// Marks the screen stale. Called on every state change, from any isolation.
func _invalidate() {
    _dirty = true
    if let a = _currentAnimation { _pendingAnimation = a }
    if !_frameRequested {
        _frameRequested = true
        // As a frame begins, what changes is still drawn with it.
        if !FrameClock.isTicking { host_frame(1) }
    }
}

nonisolated(unsafe) private var _isUpdatingViews = false

/// Runs code that brings UIKit's views up to date. What it changes in them is part of the frame that is being made, so
/// it asks for no other. An app sets everything again in `updateUIView`, and would never come to rest otherwise.
func _updatingViews<T>(_ body: () throws -> T) rethrows -> T {
    let before = _isUpdatingViews
    _isUpdatingViews = true
    defer { _isUpdatingViews = before }
    return try body()
}
/// Called when a view of UIKit looks different.
func _viewChanged() { if !_isUpdatingViews { _invalidate() } }
/// Called when a property of a view was set. A change that `UIView.animate` makes is seen in the next frame.
func _viewChanged<T: Equatable>(from old: T, to new: T) {
    if old != new, !_isUpdatingViews || _currentAnimation != nil { _invalidate() }
}
