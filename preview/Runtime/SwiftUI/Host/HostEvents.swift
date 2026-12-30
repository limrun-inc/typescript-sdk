import CHost

@_cdecl("ui_alloc") public func ui_alloc(_ n: Int32) -> UnsafeMutableRawPointer {
    .allocate(byteCount: max(1, Int(n)), alignment: 8)
}

@_cdecl("ui_free") public func ui_free(_ p: UnsafeMutableRawPointer) { p.deallocate() }

/// Runs what the page asked for, then the tasks this made ready, and asks for a frame if there is something to draw.
@MainActor func handle(_ f: () -> Void) {
    LayerClock.now = host_now() / 1000
    f()
    pump()
    if LayerClock.needsDisplay { host_frame(1) } else if FrameClock.isAwaited { host_frame(0) }
}

/// Mouse and finger: `kind` is 0 down, 1 move, 2 up, 3 cancel, 4 second button, 5 gone from the screen.
@_cdecl("ui_pointer") @MainActor public func ui_pointer(_ kind: Int32, _ x: Double, _ y: Double) {
    let (window, p) = (Components.Window.shared, CGPoint(x: x, y: y))
    handle {
        switch kind {
        case 0:
            Kept.isOver = true
            window.touchBegan(p)
        case 1: window.touchMoved(p)
        case 2: window.touchEnded(p)
        case 3: window.touchCancelled()
        case 4: window.menuRequested(p)
        default: window.hover(nil)
        }
    }
}

/// Two fingers: `kind` is 0 down, 1 move, 2 up, 3 cancel.
@_cdecl("ui_pinch") @MainActor
public func ui_pinch(_ kind: Int32, _ ax: Double, _ ay: Double, _ bx: Double, _ by: Double) {
    let (window, a, b) = (Components.Window.shared, CGPoint(x: ax, y: ay), CGPoint(x: bx, y: by))
    handle {
        switch kind {
        case 0:
            Kept.isOver = true
            window.pinchBegan(a, b)
        case 1: window.pinchMoved(a, b)
        case 2: window.pinchEnded()
        default: window.pinchCancelled()
        }
    }
}

@_cdecl("ui_wheel") @MainActor public func ui_wheel(_ x: Double, _ y: Double, _ dx: Double, _ dy: Double) {
    handle { Components.Window.shared.scrolled(CGPoint(x: x, y: y), by: CGSize(width: dx, height: dy)) }
}

/// Something happened to an element of the invisible page.
@_cdecl("ui_event") @MainActor
public func ui_event(
    _ id: Int32, _ name: UnsafePointer<UInt8>?, _ nameLen: Int32, _ value: UnsafePointer<UInt8>?, _ valueLen: Int32
) {
    let (name, value) = (hostString(name, nameLen), hostString(value, valueLen))
    handle {
        guard let layer = SemanticTree.shared.layer(Int(id)) else { return }
        if name == "activate" { layer.activate() } else { layer.reaction?.received?(name, value) }
    }
}

@_cdecl("ui_frame") @MainActor public func ui_frame() {
    var motion = Motion.still
    handle {
        FrameClock.tick()
        Session.shared.renderIfNeeded()
        FrameClock.draw()
        let isChanged = LayerClock.needsDisplay
        motion = Renderer.shared.render(Components.Window.shared.layer)
        SemanticTree.shared.frameEnded(motion, isChanged: isChanged)
    }
    motion = max(motion, FrameClock.animation)
    if motion != .still { host_frame(motion == .moves ? 1 : 0) }
}

/// The page will load another build of the app. It gets what `kept` says when it starts.
@_cdecl("ui_keep") @MainActor public func ui_keep() { if let kept = Session.shared.kept { Host.call("keep", kept) } }

/// Someone opens the app with a link. Says whether a view on the screen takes links.
@_cdecl("ui_open") @MainActor public func ui_open(_ text: UnsafePointer<UInt8>?, _ length: Int32) -> Bool {
    let actions = Session.shared.openURL
    guard let url = URL(string: hostString(text, length)) else { return false }
    handle { for action in actions { action(url) } }
    return !actions.isEmpty
}

@_cdecl("ui_tick") @MainActor public func ui_tick() { handle {} }

/// Draws again, as after an image has loaded.
@_cdecl("ui_redraw") @MainActor public func ui_redraw() { handle { LayerClock.needsDisplay = true } }

/// The page draws on a new device, which has nothing of what the app sent to the old one.
@_cdecl("ui_restart") @MainActor public func ui_restart() {
    handle {
        GraphicsNames.restart()
        FrameClock.restart()
        Renderer.shared.restart()
    }
}

/// The page's size, insets, appearance, pixels per point, chosen preview and text size. `side` is the inset left and right.
@_cdecl("ui_config") @MainActor
public func ui_config(
    _ w: Double, _ h: Double, _ top: Double, _ bottom: Double, _ side: Double, _ scale: Double, _ dark: Int32,
    _ preview: Int32, _ textSize: Int32
) {
    // The page calls this before it starts the app.
    host_repair_foundation()
    handle {
        let s = Session.shared
        s.screen = CGSize(width: w, height: h)
        s.insets = EdgeInsets(top: top, leading: side, bottom: bottom, trailing: side)
        s.dark = dark != 0
        s.textSize = DynamicTypeSize.allCases[Int(textSize)]
        if s.preview != Int(preview) {
            s.preview = Int(preview)
            s.restart(from: Host.ask("kept"))
        }
        Components.Window.shared.layer.update { $0.frame = CGRect(origin: .zero, size: s.screen) }
        Renderer.shared.size = s.screen
        Renderer.shared.scale = scale
        _invalidate()
    }
}
