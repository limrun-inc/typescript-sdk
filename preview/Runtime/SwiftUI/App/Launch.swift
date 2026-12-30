/// The app's classes for scenes. The compiler lists them, because only Objective-C can make an object from its type alone.
@MainActor public var _sceneDelegates: [(type: AnyClass, make: @MainActor () -> any UISceneDelegate)] = []

/// Tells the app's delegate that the app has started, and then the delegate of its scene. Without a class named in the
/// code, an app without a SwiftUI `App` names it in its Info.plist.
@MainActor func launch(_ delegate: any UIApplicationDelegate, isNamedInPlist: Bool) {
    let app = UIApplication.shared
    _ = delegate.application(app, willFinishLaunchingWithOptions: nil)
    _ = delegate.application(app, didFinishLaunchingWithOptions: nil)
    NotificationCenter.default.post(name: UIApplication.didFinishLaunchingNotification, object: app)

    let scene = UIWindowScene.shared
    let options = UIScene.ConnectionOptions()
    let named = delegate.application(app, configurationForConnecting: scene.session, options: options).delegateClass
    if let chosen = _sceneDelegates.first(where: { named.map { [type = $0.type] in type == $0 } ?? isNamedInPlist }) {
        let delegate = chosen.make()
        scene.delegate = delegate
        delegate.scene(scene, willConnectTo: scene.session, options: options)
        delegate.sceneWillEnterForeground(scene)
        delegate.sceneDidBecomeActive(scene)
    }
    delegate.applicationDidBecomeActive(app)
}

/// Starts an app that has a delegate instead of a SwiftUI `App`.
@MainActor public func _runDelegate(_ delegate: any UIApplicationDelegate) {
    UIWindow.isMadeByApp = true
    UIApplication.shared.delegate = delegate
    launch(delegate, isNamedInPlist: true)
    if UIWindow.made?.rootViewController == nil {
        Host.warn("The app has shown no window. Those from storyboards are not supported yet")
    }

    _start { c in
        guard let controller = UIWindow.made?.rootViewController else { return [] }
        return c.build(RootController(controller: controller).id(ObjectIdentifier(controller)))
    }
}

/// The view controller that fills the window.
struct RootController: View {
    let controller: UIViewController
    var body: some View {
        // SwiftUI's views keep clear of the bars themselves.
        if controller.content != nil {
            Held(controller: controller)
        } else {
            Held(controller: controller).ignoresSafeArea()
        }
    }
    struct Held: UIViewControllerRepresentable {
        let controller: UIViewController
        func makeUIViewController(context: Context) -> UIViewController { controller }
        func updateUIViewController(_ controller: UIViewController, context: Context) {}
    }
}
