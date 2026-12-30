import Foundation
import Graphics
import Layers

/// Takes what is dragged over a layer and let go there. Places are in the layer's coordinates.
@MainActor package struct DropTarget {
    /// What happens to a thing that is let go. A copy shows a plus.
    package enum Answer { case copies, moves, refuses }
    package var accepts: (Any) -> Bool
    package var moved: (Any, CGPoint) -> Answer
    package var left: () -> Void
    /// Comes in place of `left`.
    package var dropped: (Any, CGPoint) -> Void

    package init(
        accepts: @escaping (Any) -> Bool, moved: @escaping (Any, CGPoint) -> Answer, left: @escaping () -> Void,
        dropped: @escaping (Any, CGPoint) -> Void
    ) {
        self.accepts = accepts
        self.moved = moved
        self.left = left
        self.dropped = dropped
    }
}

/// Lifts a layer when a finger holds it, and carries a picture of it to where it is let go. Specified in
/// Specs/Interaction/DragAndDrop.md.
@MainActor package final class Dragging: Component {
    /// What is dragged, asked for when the finger lifts it. Nil means that there is nothing to drag.
    package var cargo: () -> Any? = { nil }
    package var plate = RGBA.white
    /// The size of what the app shows instead of the layer itself, if it does.
    package var ownSize: CGSize?
    /// Called when the finger lifts something, when that leaves its place, and when all of it is over.
    package var lifted: () -> Void = {}, left: () -> Void = {}, over: () -> Void = {}

    private enum Stage { case rests, isLifted, isAway, settles }
    private var stage = Stage.rests, carried: Any?, home = CGRect.zero
    private weak var target: Responder?
    private var answer = DropTarget.Answer.refuses
    /// `whole` moves and grows. It holds the badge and `body`, which fades as one: the plate and what is on it.
    private let whole = Layer(), body = Layer(), plateLayer = Layer(), sheet = Layer(), own = Layer(), badge = Layer()

    override package init() {
        super.init()
        responder.layer?.touchability = .off
        layer.setSublayers([whole])
        badge.update {
            $0.frame = CGRect(x: 0, y: 0, width: 24, height: 24)
            $0.contents = .fill(.capsule, .color(.white))
            $0.transform.scale = .zero
        }
        let disk = Layer()
        let across = Layer()
        let down = Layer()
        disk.update {
            $0.frame = CGRect(x: 1, y: 1, width: 22, height: 22)
            $0.contents = .fill(.capsule, .color(SystemColor.green.light))
        }
        across.update {
            $0.frame = CGRect(x: 6.5, y: 11.1, width: 11, height: 1.8)
            $0.contents = .fill(.capsule, .color(.white))
        }
        down.update {
            $0.frame = CGRect(x: 11.1, y: 6.5, width: 1.8, height: 11)
            $0.contents = .fill(.capsule, .color(.white))
        }
        badge.setSublayers([disk, across, down])
    }
    override package func host(_ index: Int) -> Layer { own }

    /// What makes a layer draggable.
    package func recognizers(for source: @escaping () -> Layer?) -> [Recognizer] {
        [
            Recognizer(
                .press(seconds: 0.33, distance: 10), ended: { [weak self] _ in source().map { self?.lift($0) } }),
            // A finger that stays where it is may still open a menu.
            Recognizer(
                .drag(distance: 4, nil), changed: { [weak self] in self?.move($0) },
                ended: { [weak self] in self?.drop($0) }, reset: { [weak self] in self?.settle(nil) },
                isReady: { [weak self] in self?.stage == .isLifted }),
        ]
    }

    // MARK: On the way

    private func lift(_ source: Layer) {
        guard let new = cargo() else { return }
        (carried, stage) = (new, .isLifted)
        let corner = source.screenMatrix(CGPoint.zero)
        home = CGRect(origin: corner, size: source.properties.frame.size)
        layer.onFrame = nil
        whole.update {
            ($0.frame, $0.opacity, $0.transform) = (home, 1, .identity)
        }
        body.update {
            ($0.opacity, $0.isGroup) = (1, true)
            $0.shadow = Shadow(color: .black.faded(0), blur: 2)
        }
        let picture = source.copy()
        picture.update {
            $0.frame = CGRect(origin: .zero, size: home.size)
            ($0.opacity, $0.transform) = (1, .identity)
        }
        show(picture, home.size)
        let growth = Self.growth(home.width)
        whole.update(.spring(0.3)) { $0.transform.scale = CGSize(width: growth, height: growth) }
        body.update(.spring(0.3)) { $0.shadow = Shadow(color: .black.faded(0.15), blur: 2) }
        lifted()
    }
    /// A tenth larger, but wide things grow by no more than 13 points.
    private static func growth(_ width: CGFloat) -> CGFloat { min(1.1, 1 + 13 / max(1, width)) }

    private func show(_ picture: Layer, _ size: CGSize) {
        let all = CGRect(origin: .zero, size: size)
        body.update { $0.frame = all }
        plateLayer.update {
            $0.frame = all
            $0.contents = .fill(.rectangle, .color(plate))
            $0.shadow = Shadow(color: .black.faded(0.12), blur: 20)
        }
        sheet.update { $0.frame = all }
        sheet.setSublayers([picture])
        badge.update { $0.frame.origin = CGPoint(x: size.width - 12, y: -12) }
        body.setSublayers([plateLayer, sheet])
        whole.setSublayers([body, badge])
    }

    private func move(_ d: Drag) {
        if stage == .isLifted, hypot(d.translation.width, d.translation.height) >= 10 {
            stage = .isAway
            if let ownSize {
                show(own, ownSize)
                // The app's picture is held by its middle.
                home = CGRect(
                    x: d.screenStart.x - ownSize.width / 2, y: d.screenStart.y - ownSize.height / 2,
                    width: ownSize.width, height: ownSize.height)
            }
            body.update { $0.opacity = 0.8 }
            left()
        }
        guard stage == .isAway, let carried else { return }
        whole.update {
            $0.frame = home.offsetBy(
                dx: d.screenLocation.x - d.screenStart.x, dy: d.screenLocation.y - d.screenStart.y)
        }
        let found = Window.shared.dropTarget(at: d.screenLocation, for: carried)
        if found !== target {
            target?.drop?.left()
            target = found
        }
        answer = .refuses
        if let target, let drop = target.drop { answer = drop.moved(carried, target.place(d.screenLocation)) }
        let size: CGFloat = answer == .copies ? 1 : 0
        badge.update(.spring(0.25)) { $0.transform.scale = CGSize(width: size, height: size) }
    }

    private func drop(_ d: Drag) {
        guard stage == .isAway, let carried, let target, let drop = target.drop, answer != .refuses else {
            return settle(nil)
        }
        self.target = nil
        settle(target)
        drop.dropped(carried, target.place(d.screenLocation))
    }

    /// Goes into where it was let go, or back to where it came from. The app's own picture has no way back.
    private func settle(_ target: Responder?) {
        guard stage == .isLifted || stage == .isAway else { return }
        let isBack = target == nil && (stage == .isLifted || ownSize == nil)
        self.target?.drop?.left()
        (self.target, carried, stage) = (nil, nil, .settles)
        badge.update { $0.transform.scale = .zero }
        let timing = Timing.spring(0.4)
        body.update { $0.opacity = 1 }
        whole.update(timing) {
            if isBack {
                ($0.frame, $0.transform) = (home, .identity)
            } else {
                let size: CGFloat = target == nil ? 1.65 : 0.33
                $0.transform.scale = CGSize(width: size, height: size)
                $0.opacity = 0
            }
        }
        if isBack { for shaded in [body, plateLayer] { shaded.update(timing) { $0.shadow?.color = .black.faded(0) } } }
        let end = LayerClock.now + timing.total
        layer.onFrame = { [weak self] _ in
            guard let self, LayerClock.isPast(end) else { return .moves }
            stage = .rests
            whole.setSublayers([])
            over()
            return .still
        }
    }
}

extension Responder {
    /// A place on the screen in the layer's own coordinates.
    fileprivate func place(_ p: CGPoint) -> CGPoint { layer?.screenMatrix.inverse?(p) ?? p }
}
