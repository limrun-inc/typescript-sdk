extension View {
    public func scrollIndicators(_ v: ScrollIndicatorVisibility, axes: Axis.Set = [.horizontal, .vertical]) -> some View
    { env { $0.f.indicators = v != .hidden && v != .never } }

    public func defaultScrollAnchor(_ a: UnitPoint?) -> some View {
        env { $0.f.scrollAnchors = ScrollAnchors(start: a, change: a, short: a) }
    }

    public func defaultScrollAnchor(_ a: UnitPoint?, for role: ScrollAnchorRole) -> some View {
        env {
            switch role {
            case .initialOffset: $0.f.scrollAnchors.start = a
            case .sizeChanges: $0.f.scrollAnchors.change = a
            case .alignment: $0.f.scrollAnchors.short = a
            }
        }
    }

    public func scrollDismissesKeyboard(_ m: ScrollDismissesKeyboardMode) -> some View {
        env { $0.f.scrollEndsEditing = !m.isNever }
    }

    public func scrollBounceBehavior(_ b: ScrollBounceBehavior, axes: Axis.Set = .vertical) -> some View {
        env { $0.f.scrollBounces = !b.isBySize }
    }

    public func scrollDisabled(_ d: Bool) -> some View { env { $0.f.scrollDisabled = d } }

    public func scrollContentBackground(_ v: Visibility) -> some View {
        env { $0.f.scrollBackgroundHidden = v == .hidden }
    }

    public func scrollClipDisabled(_ d: Bool = true) -> some View { env { $0.f.scrollClips = !d } }

    public func scrollIndicatorsFlash(onAppear: Bool) -> some View {
        wrap { c, e in
            let hasFlashed = c.slot(0, false)
            if onAppear, !hasFlashed.v { Session.shared.afterCommit.append { findScroll(e)?.flash() } }
            hasFlashed.v = true
            return e
        }
    }

    public func scrollIndicatorsFlash<V: Equatable>(trigger value: V) -> some View {
        wrap { c, e in
            let last = c.slot(0, value)
            if last.v != value { Session.shared.afterCommit.append { findScroll(e)?.flash() } }
            last.v = value
            return e
        }
    }

    public func contentMargins(_ e: Edge.Set = .all, _ v: CGFloat?, for p: ContentMarginPlacement = .automatic)
        -> some View
    {
        env {
            let i = e.insets(v ?? 0)
            let o = $0.f.scrollContentMargins
            $0.f.scrollContentMargins = EdgeInsets(
                top: max(o.top, i.top), leading: max(o.leading, i.leading), bottom: max(o.bottom, i.bottom),
                trailing: max(o.trailing, i.trailing))
        }
    }

    public func contentMargins(_ v: CGFloat, for p: ContentMarginPlacement = .automatic) -> some View {
        contentMargins(.all, v, for: p)
    }

    public func onScrollGeometryChange<T: Equatable>(
        for t: T.Type, of g: @escaping (ScrollGeometry) -> T, action: @escaping (T, T) -> Void
    ) -> some View {
        wrap { c, e in
            let last = c.slot(0, g(ScrollGeometry()))
            findScroll(e)?.onGeometry.append {
                let old = last.v
                last.v = g($0)
                if last.v != old { action(old, last.v) }
            }
            return e
        }
    }

    public func onScrollPhaseChange(_ action: @escaping (ScrollPhase, ScrollPhase) -> Void) -> some View {
        onScrollPhaseChange { old, new, _ in action(old, new) }
    }

    public func onScrollPhaseChange(
        _ action: @escaping (ScrollPhase, ScrollPhase, ScrollPhaseChangeContext) -> Void
    ) -> some View {
        wrap { _, e in
            findScroll(e)?.onPhase.append(action)
            return e
        }
    }

    /// Told again whenever the view is placed, with whether enough of it is on the screen.
    public func onScrollVisibilityChange(threshold: Double = 0.5, _ action: @escaping (Bool) -> Void) -> some View {
        onGeometryChange(for: Bool.self) {
            let frame = $0.frame(in: .global)
            let shown = frame.intersection(CGRect(origin: .zero, size: Session.shared.screen))
            let whole = frame.width * frame.height
            return whole > 0 && !shown.isNull && shown.width * shown.height / whole >= threshold
        } action: {
            action($0)
        }
    }

    public func refreshable(action: @escaping @MainActor () async -> Void) -> some View {
        env { $0.f.refresh = RefreshAction { await action() } }
    }
}

public enum ScrollAnchorRole: Hashable, Sendable { case initialOffset, sizeChanges, alignment }
