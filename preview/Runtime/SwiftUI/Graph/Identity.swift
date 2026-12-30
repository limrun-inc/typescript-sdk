// The view graph: persistent identity (StateNode) plus a fresh tree of layout
// elements (LayoutElement) on every render.

enum ChildKey: Hashable { case at(Int), id(AnyHashable) }

@MainActor public final class StateNode {
    nonisolated(unsafe) private static var counter = 1
    /// Views of UIKit take numbers from here too.
    nonisolated static func nextNumber() -> Int {
        counter += 1
        return counter
    }
    let id: Int
    var type: ObjectIdentifier?
    var kids: [ChildKey: StateNode] = [:]
    var gen = 0
    var slots: [Int: AnyObject] = [:]
    /// What the last build of the app had here.
    var kept: Kept?
    /// The same in every build, for places whose key is a number that is new every time.
    var name: String?
    /// Without generic arguments, since those of a tab view, for example, change whenever its content does.
    var typeName: String? {
        type.map { String(_typeName(unsafeBitCast($0, to: Any.Type.self)).prefix { $0 != "<" }) }
    }
    var onRemove: [() -> Void] = []
    nonisolated init() {
        id = Self.nextNumber()
    }

    func remove() {
        for k in kids.values { k.remove() }
        for f in onRemove { f() }
        kids = [:]
        onRemove = []
    }
    func prune(_ g: Int) {
        for (key, k) in kids {
            if k.gen != g {
                kids[key] = nil
                k.remove()
            } else {
                k.prune(g)
            }
        }
    }
}

final class Ref<T> {
    var v: T
    init(_ v: T) { self.v = v }
}
