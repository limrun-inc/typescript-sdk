@MainActor @preconcurrency public protocol App {
    associatedtype Body: Scene
    @SceneBuilder @MainActor @preconcurrency var body: Body { get }
    @MainActor @preconcurrency init()
}

extension App {
    @MainActor public static func main() {
        let app = Self()
        launchInSteps()
        _start { c in
            connect(app, c)
            return app.body._scene(c.child(.at(0), Body.self)) ?? []
        }
    }
}

@MainActor func _start(_ app: ((_BuildContext) -> [LayoutElement])?) {
    setvbuf(stdout, nil, _IOLBF, 0)
    Host.call("previews", (app == nil ? "0" : "1") + "\n" + _previews.map(\.name).joined(separator: "\n"))
    Session.shared.content = { c in
        let i = Session.shared.preview ?? -1
        if i >= 0, i < _previews.count { return c.child(.at(1000 + i), _Preview.self).build(_previews[i].make()) }
        if let app { return app(c) }
        return _previews.first.map { c.build($0.make()) }
            ?? c.build(Text("Nothing to preview").foregroundStyle(.secondary))
    }
    _invalidate()
}
/// An app starts in the background and becomes active in two steps. Its views come with the first of them.
@MainActor private func launchInSteps() {
    let session = Session.shared
    func enter(_ phase: ScenePhase) {
        session.phase = phase
        _invalidate()
    }
    func tell(_ scene: Notification.Name, _ app: Notification.Name) {
        NotificationCenter.default.post(name: scene, object: UIWindowScene.shared)
        NotificationCenter.default.post(name: app, object: UIApplication.shared)
    }
    session.phase = .background
    if UIApplication.shared.delegate == nil {
        let started = UIApplication.didFinishLaunchingNotification
        NotificationCenter.default.post(name: started, object: UIApplication.shared)
    }
    session.launch = [
        { enter(.inactive) },
        {
            tell(UIScene.willEnterForegroundNotification, UIApplication.willEnterForegroundNotification)
            enter(.active)
        },
        { tell(UIScene.didActivateNotification, UIApplication.didBecomeActiveNotification) },
    ]
}
