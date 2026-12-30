extension GestureSpec {
    /// What follows the finger for this gesture.
    var recognizer: Recognizer {
        let kind: Recognizer.Kind =
            switch k {
            case .tap(let n): .tap(count: n)
            case .long(let seconds, let distance): .press(seconds: seconds, distance: distance)
            case .drag(let distance): .drag(distance: distance, nil)
            case .magnify(let least): .pinch(least: least)
            case .rotate(let least): .turn(least: least)
            }
        return Recognizer(
            kind, changed: { self.changed(self.value($0)) }, ended: { self.ended(self.value($0)) },
            reset: { self.reset() }, isReady: { self.isReady() })
    }

    private func value(_ d: Drag) -> Touch {
        var touch = Touch()
        if space == .local {
            (touch.start, touch.location, touch.velocity) = (d.start, d.location, d.velocity)
        } else {
            touch.start = CGPoint(x: d.screenStart.x - origin.x, y: d.screenStart.y - origin.y)
            touch.location = CGPoint(x: d.screenLocation.x - origin.x, y: d.screenLocation.y - origin.y)
            touch.velocity = d.screenVelocity
        }
        (touch.scale, touch.scaleSpeed) = (d.scale, d.scaleSpeed)
        (touch.angle, touch.angleSpeed) = (.radians(d.angle), .radians(d.angleSpeed))
        if d.size.width > 0, d.size.height > 0 {
            touch.anchor = UnitPoint(x: d.start.x / d.size.width, y: d.start.y / d.size.height)
        }
        return touch
    }

    /// Remembers where the space that the app wants places in is.
    func findSpace() {
        guard case .named(let name) = space else { return }
        // It moves when something around it scrolls, so that has to lay out again.
        for scroller in GeometryProxy.scrollers { scroller.tracked = true }
        origin = GeometryProxy.spaces[name]?.origin ?? .zero
    }
}
