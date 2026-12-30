extension View {
    private func present(
        _ b: Binding<Bool>, _ onDismiss: (() -> Void)?, _ animation: Animation = .nav, closing: Animation = .alert,
        _ layer: @escaping (_BuildContext, @escaping () -> Void) -> Presentation
    ) -> some View {
        let me = self
        return Built { c in
            let was = c.slot(0, false)
            let on = b.wrappedValue
            if on, !was.v, Session.shared.transaction == nil, c.node.slots[1] != nil {
                Session.shared.transaction = animation
            }
            if was.v, !on {
                if Session.shared.transaction == nil { Session.shared.transaction = closing }
                if let onDismiss { Session.shared.afterCommit.append(onDismiss) }
            }
            _ = c.slot(1, true)
            was.v = on
            let e = c.build(me)
            if on {
                Session.shared.presentations.append(
                    layer(c.child(.at(50), Presentation.self)) { withAnimation(closing) { b.wrappedValue = false } })
            }
            return e
        }
    }

    public func sheet<V: View>(
        isPresented: Binding<Bool>, onDismiss: (() -> Void)? = nil, @ViewBuilder content: @escaping () -> V
    ) -> some View {
        present(isPresented, onDismiss) { c, close in sheetLayer(c, full: false, close: close) { $0.build(content()) } }
    }

    public func sheet<I: Identifiable, V: View>(
        item: Binding<I?>, onDismiss: (() -> Void)? = nil, @ViewBuilder content: @escaping (I) -> V
    ) -> some View {
        present(item.flag, onDismiss) { c, close in
            sheetLayer(c, full: false, close: close) { x in
                item.wrappedValue.map { x.build(content($0).id($0.id)) } ?? []
            }
        }
    }

    public func fullScreenCover<V: View>(
        isPresented: Binding<Bool>, onDismiss: (() -> Void)? = nil, @ViewBuilder content: @escaping () -> V
    ) -> some View {
        present(isPresented, onDismiss) { c, close in sheetLayer(c, full: true, close: close) { $0.build(content()) } }
    }

    public func fullScreenCover<I: Identifiable, V: View>(
        item: Binding<I?>, onDismiss: (() -> Void)? = nil, @ViewBuilder content: @escaping (I) -> V
    ) -> some View {
        present(item.flag, onDismiss) { c, close in
            sheetLayer(c, full: true, close: close) { x in
                item.wrappedValue.map { x.build(content($0).id($0.id)) } ?? []
            }
        }
    }

    public func popover<V: View>(
        isPresented: Binding<Bool>, attachmentAnchor: PopoverAttachmentAnchor = .rect, arrowEdge: Edge? = nil,
        @ViewBuilder content: @escaping () -> V
    ) -> some View {
        opener { me, at in
            me.present(isPresented, nil) { c, close in
                let make: (_BuildContext) -> [LayoutElement] = { $0.build(content()) }
                return Session.shared.device.isPad
                    ? popoverLayer(c, at: at, close: close, make) : sheetLayer(c, full: false, close: close, make)
            }
        }
    }

    /// Lets a presentation know where on the screen the view is that opens it.
    private func opener<V: View>(
        @ViewBuilder _ present: @escaping (_WrapView<Self>, Ref<CGRect>) -> V
    ) -> some View {
        Built { c in
            let at = c.slot(0, CGRect.zero)
            let me = wrap { c, e in
                let x = EffectElement(c, e)
                x.onLayout = { at.v = $0.frame.offsetBy(dx: 0, dy: -($0.env.f.geoScroll?.offset ?? 0)) }
                return x
            }
            return c.build(present(me, at))
        }
    }

    public func inspector<V: View>(isPresented: Binding<Bool>, @ViewBuilder content: @escaping () -> V) -> some View {
        sheet(isPresented: isPresented, content: content)
    }

    public func alert<A: View>(
        _ k: LocalizedStringKey, isPresented: Binding<Bool>, @ViewBuilder actions: @escaping () -> A
    ) -> some View { alert(Text(k), isPresented: isPresented, actions: actions) { EmptyView() } }

    public func alert<A: View, M: View>(
        _ k: LocalizedStringKey, isPresented: Binding<Bool>, @ViewBuilder actions: @escaping () -> A,
        @ViewBuilder message: @escaping () -> M
    ) -> some View { alert(Text(k), isPresented: isPresented, actions: actions, message: message) }

    @_disfavoredOverload public func alert<S: StringProtocol, A: View>(
        _ s: S, isPresented: Binding<Bool>, @ViewBuilder actions: @escaping () -> A
    ) -> some View { alert(Text(s), isPresented: isPresented, actions: actions) { EmptyView() } }

    @_disfavoredOverload public func alert<S: StringProtocol, A: View, M: View>(
        _ s: S, isPresented: Binding<Bool>, @ViewBuilder actions: @escaping () -> A,
        @ViewBuilder message: @escaping () -> M
    ) -> some View { alert(Text(s), isPresented: isPresented, actions: actions, message: message) }

    public func alert<A: View, M: View>(
        _ t: Text, isPresented: Binding<Bool>, @ViewBuilder actions: @escaping () -> A,
        @ViewBuilder message: @escaping () -> M
    ) -> some View {
        present(isPresented, nil, .alert) { c, close in
            alertLayer(c, t, dialog: false, showTitle: true, close: close, actions(), message())
        }
    }

    public func alert<T, A: View, M: View>(
        _ k: LocalizedStringKey, isPresented: Binding<Bool>, presenting: T?, @ViewBuilder actions: @escaping (T) -> A,
        @ViewBuilder message: @escaping (T) -> M
    ) -> some View {
        alert(Text(k), isPresented: isPresented, presenting: presenting, actions: actions, message: message)
    }
    public func alert<T, A: View>(
        _ t: Text, isPresented: Binding<Bool>, presenting: T?, @ViewBuilder actions: @escaping (T) -> A
    ) -> some View {
        alert(t, isPresented: isPresented, presenting: presenting, actions: actions) { _ in EmptyView() }
    }
    public func alert<T, A: View, M: View>(
        _ t: Text, isPresented: Binding<Bool>, presenting: T?, @ViewBuilder actions: @escaping (T) -> A,
        @ViewBuilder message: @escaping (T) -> M
    ) -> some View {
        alert(
            t, isPresented: isPresented, actions: { if let p = presenting { actions(p) } },
            message: { if let p = presenting { message(p) } })
    }

    public func alert<T, A: View>(
        _ k: LocalizedStringKey, isPresented: Binding<Bool>, presenting: T?, @ViewBuilder actions: @escaping (T) -> A
    ) -> some View {
        alert(
            Text(k), isPresented: isPresented, actions: { if let p = presenting { actions(p) } },
            message: { EmptyView() })
    }

    @_disfavoredOverload public func alert<S: StringProtocol, T, A: View, M: View>(
        _ s: S, isPresented: Binding<Bool>, presenting: T?, @ViewBuilder actions: @escaping (T) -> A,
        @ViewBuilder message: @escaping (T) -> M
    ) -> some View {
        alert(
            Text(s), isPresented: isPresented, actions: { if let p = presenting { actions(p) } },
            message: { if let p = presenting { message(p) } })
    }

    @_disfavoredOverload public func alert<S: StringProtocol, T, A: View>(
        _ s: S, isPresented: Binding<Bool>, presenting: T?, @ViewBuilder actions: @escaping (T) -> A
    ) -> some View { alert(s, isPresented: isPresented, presenting: presenting, actions: actions) { _ in EmptyView() } }

    public func alert<E: LocalizedError, A: View>(
        isPresented: Binding<Bool>, error: E?, @ViewBuilder actions: @escaping () -> A
    ) -> some View {
        alert(Text(error?.errorDescription ?? ""), isPresented: isPresented, presenting: error) { _ in actions() }
    }
    public func alert<E: LocalizedError, A: View, M: View>(
        isPresented: Binding<Bool>, error: E?, @ViewBuilder actions: @escaping (E) -> A,
        @ViewBuilder message: @escaping (E) -> M
    ) -> some View {
        alert(
            Text(error?.errorDescription ?? ""), isPresented: isPresented, presenting: error, actions: actions,
            message: message)
    }

    public func alert(isPresented: Binding<Bool>, content: @escaping () -> Alert) -> some View {
        present(isPresented, nil, .alert) { c, close in
            let a = content()
            return alertLayer(c, a.t, dialog: false, showTitle: true, close: close, a.actions, a.m)
        }
    }

    public func alert<I: Identifiable>(item: Binding<I?>, content: @escaping (I) -> Alert) -> some View {
        alert(isPresented: item.flag) { content(item.wrappedValue!) }
    }

    public func confirmationDialog<A: View>(
        _ k: LocalizedStringKey, isPresented: Binding<Bool>, titleVisibility: Visibility = .automatic,
        @ViewBuilder actions: @escaping () -> A
    ) -> some View {
        confirmationDialog(Text(k), isPresented: isPresented, titleVisibility: titleVisibility, actions: actions) {
            EmptyView()
        }
    }

    public func confirmationDialog<A: View, M: View>(
        _ k: LocalizedStringKey, isPresented: Binding<Bool>, titleVisibility: Visibility = .automatic,
        @ViewBuilder actions: @escaping () -> A, @ViewBuilder message: @escaping () -> M
    ) -> some View {
        confirmationDialog(
            Text(k), isPresented: isPresented, titleVisibility: titleVisibility, actions: actions, message: message)
    }

    @_disfavoredOverload public func confirmationDialog<S: StringProtocol, A: View>(
        _ s: S, isPresented: Binding<Bool>, titleVisibility: Visibility = .automatic,
        @ViewBuilder actions: @escaping () -> A
    ) -> some View {
        confirmationDialog(Text(s), isPresented: isPresented, titleVisibility: titleVisibility, actions: actions) {
            EmptyView()
        }
    }

    @_disfavoredOverload public func confirmationDialog<S: StringProtocol, A: View, M: View>(
        _ s: S, isPresented: Binding<Bool>, titleVisibility: Visibility = .automatic,
        @ViewBuilder actions: @escaping () -> A, @ViewBuilder message: @escaping () -> M
    ) -> some View {
        confirmationDialog(
            Text(s), isPresented: isPresented, titleVisibility: titleVisibility, actions: actions, message: message)
    }

    @_disfavoredOverload public func confirmationDialog<S: StringProtocol, T, A: View>(
        _ s: S, isPresented: Binding<Bool>, titleVisibility: Visibility = .automatic, presenting: T?,
        @ViewBuilder actions: @escaping (T) -> A
    ) -> some View {
        confirmationDialog(Text(s), isPresented: isPresented, titleVisibility: titleVisibility) {
            if let presenting { actions(presenting) }
        } message: {
            EmptyView()
        }
    }

    @_disfavoredOverload public func confirmationDialog<S: StringProtocol, T, A: View, M: View>(
        _ s: S, isPresented: Binding<Bool>, titleVisibility: Visibility = .automatic, presenting: T?,
        @ViewBuilder actions: @escaping (T) -> A, @ViewBuilder message: @escaping (T) -> M
    ) -> some View {
        confirmationDialog(Text(s), isPresented: isPresented, titleVisibility: titleVisibility) {
            if let presenting { actions(presenting) }
        } message: {
            if let presenting { message(presenting) }
        }
    }

    public func confirmationDialog<A: View, M: View>(
        _ title: Text, isPresented: Binding<Bool>, titleVisibility: Visibility = .automatic,
        @ViewBuilder actions: @escaping () -> A, @ViewBuilder message: @escaping () -> M
    ) -> some View {
        opener { me, at in
            me.present(isPresented, nil) { c, close in
                alertLayer(
                    c, title, dialog: true, showTitle: titleVisibility == .visible, at: at, close: close, actions(),
                    message())
            }
        }
    }

    public func actionSheet(isPresented: Binding<Bool>, content: @escaping () -> ActionSheet) -> some View {
        opener { me, at in
            me.present(isPresented, nil) { c, close in
                let sheet = content()
                return alertLayer(
                    c, sheet.title, dialog: true, showTitle: true, at: at, close: close, sheet.buttons.views,
                    sheet.message)
            }
        }
    }

    public func actionSheet<I: Identifiable>(item: Binding<I?>, content: @escaping (I) -> ActionSheet) -> some View {
        actionSheet(isPresented: item.flag) { content(item.wrappedValue!) }
    }

    func sheetInfo(_ f: @escaping (SheetInfo) -> Void) -> some View {
        let me = self
        return Built { c in
            if let s = c.env[SheetKey.self] { f(s) }
            return c.build(me)
        }
    }

    public func presentationDetents(_ d: Set<PresentationDetent>) -> some View { sheetInfo { $0.detents = d } }

    public func presentationDetents(_ d: Set<PresentationDetent>, selection: Binding<PresentationDetent>) -> some View {
        sheetInfo {
            $0.detents = d
            $0.sel = selection
        }
    }

    public func presentationDragIndicator(_ v: Visibility) -> some View {
        sheetInfo { if v != .automatic { $0.indicator = v == .visible } }
    }

    public func presentationCornerRadius(_ r: CGFloat?) -> some View { sheetInfo { if let r { $0.radius = r } } }

    @_disfavoredOverload public func presentationBackground<S: ShapeStyle>(_ s: S) -> some View {
        sheetInfo { $0.bg = { c in [FillElement(c, paint: s.paint(c.env), shape: nil)] } }
    }

    public func presentationBackground<V: View>(alignment: Alignment = .center, @ViewBuilder content: @escaping () -> V)
        -> some View
    { sheetInfo { $0.bg = { $0.build(content()) } } }

    public func interactiveDismissDisabled(_ d: Bool = true) -> some View { sheetInfo { $0.noDismiss = d } }
}
