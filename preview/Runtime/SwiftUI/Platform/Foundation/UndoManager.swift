/// Remembers how to take changes back. What registers during one event is one step.
open class UndoManager: NSObject, @unchecked Sendable {
    private struct Step {
        var name = "", isOpen = true
        var actions: [() -> Void] = []
    }
    private var back: [Step] = [], forth: [Step] = [], disabled = 0, depth = 0
    public private(set) var isUndoing = false, isRedoing = false
    public var levelsOfUndo = 0, groupsByEvent = true
    public override init() {}

    open var canUndo: Bool { !back.isEmpty }
    open var canRedo: Bool { !forth.isEmpty }
    open var isUndoRegistrationEnabled: Bool { disabled == 0 }
    open func disableUndoRegistration() { disabled += 1 }
    open func enableUndoRegistration() { disabled = max(0, disabled - 1) }
    open var groupingLevel: Int { depth }
    open func beginUndoGrouping() {
        if depth == 0 { close() }
        depth += 1
    }
    open func endUndoGrouping() {
        depth = max(0, depth - 1)
        if depth == 0 { close() }
    }
    private func close() { if !back.isEmpty { back[back.count - 1].isOpen = false } }

    open func registerUndo<Target: AnyObject>(withTarget target: Target, handler: @escaping (Target) -> Void) {
        guard isUndoRegistrationEnabled else { return }
        let action = { [weak target] in if let target { handler(target) } }
        if isUndoing {
            forth[forth.count - 1].actions.append(action)
            return
        }
        if !isRedoing { forth = [] }
        if back.last?.isOpen != true {
            back.append(Step())
            if levelsOfUndo > 0, back.count > levelsOfUndo { back.removeFirst() }
            if groupsByEvent, depth == 0 { DispatchQueue.main.async { self.close() } }
        }
        back[back.count - 1].actions.append(action)
        _invalidate()
    }
    open func undo() {
        guard let step = back.popLast() else { return }
        isUndoing = true
        forth.append(Step(name: step.name, isOpen: false))
        step.actions.reversed().forEach { $0() }
        isUndoing = false
        _invalidate()
    }
    open func redo() {
        guard let step = forth.popLast() else { return }
        isRedoing = true
        close()
        step.actions.reversed().forEach { $0() }
        close()
        if !back.isEmpty { back[back.count - 1].name = step.name }
        isRedoing = false
        _invalidate()
    }
    open func removeAllActions() { (back, forth) = ([], []) }

    open func setActionName(_ name: String) { if !back.isEmpty { back[back.count - 1].name = name } }
    open var undoActionName: String { back.last?.name ?? "" }
    open var redoActionName: String { forth.last?.name ?? "" }
    open var undoMenuItemTitle: String { undoActionName.isEmpty ? "Undo" : "Undo " + undoActionName }
    open var redoMenuItemTitle: String { redoActionName.isEmpty ? "Redo" : "Redo " + redoActionName }
}

private struct UndoManagerKey: EnvironmentKey {
    nonisolated(unsafe) static let defaultValue: UndoManager? = UndoManager()
}
extension EnvironmentValues {
    /// One for the whole app.
    public var undoManager: UndoManager? { self[UndoManagerKey.self] }
}
