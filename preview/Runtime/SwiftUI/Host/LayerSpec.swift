/// What one layer should be after a render. Views build these from scratch every time, and `LayerTree` changes the
/// layers that are already on the screen to match.
@MainActor final class LayerSpec {
    typealias Change = (inout LayerProperties) -> Void

    let id: Int
    var look = LayerProperties()
    /// How changes since the last render play out. Nil shows them at once.
    var timing: Timing?
    /// How it looks before it appears and after it is gone. It fades unless told otherwise.
    var enter: Change = { $0.opacity = 0 }, exit: Change = { $0.opacity = 0 }
    /// How its last change plays out, if it says so itself.
    var exitTiming: Timing?
    /// The same layer and what is in it as they look when it takes the place of another view, or when another takes its
    /// place, if there is one.
    var arrives: (() -> LayerSpec?)?, leaves: (() -> LayerSpec?)?
    var touchability = Touchability.normal
    var recognizers: [Recognizer] = []
    /// How far next to the layer a finger still means it.
    var reach: CGFloat = 0
    var rank = Responder.Rank.normal
    var pressedLook: Change?
    var semantics: Semantics?
    /// Sets up what else the layer reacts to.
    var react: ((Responder) -> Void)?
    /// Shows only what this one covers.
    var mask: LayerSpec?
    /// The native component that draws here.
    var component: Component?
    private(set) var kids: [LayerSpec] = []
    /// Which of the component's places new kids go to, and which place of its parent's this one is in.
    var hostIndex = 0
    private(set) var place = 0
    private(set) weak var parent: LayerSpec?

    init(_ id: Int, _ frame: CGRect = .zero) {
        self.id = id
        look.frame = frame
    }
    /// Gives its place and what it draws to the same layer as it looks at another time.
    func lend(_ look: inout LayerProperties) {
        look.frame = self.look.frame
        if component == nil { (look.contents, look.clip) = (self.look.contents, self.look.clip) }
    }
    func add(_ kid: LayerSpec) {
        kid.parent = self
        kid.place = hostIndex
        kids.append(kid)
    }
}
