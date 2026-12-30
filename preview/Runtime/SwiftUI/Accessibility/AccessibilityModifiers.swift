extension View {
    func semantics(_ change: @escaping (inout Semantics) -> Void) -> some View {
        wrap { c, e in
            let x = EffectElement(c, e)
            x.setup = { d, _ in
                var s = Semantics()
                change(&s)
                d.semantics = s
            }
            return x
        }
    }

    public func accessibilityLabel(_ t: Text) -> some View { semantics { $0.label = t.plain } }

    public func accessibilityLabel(_ k: LocalizedStringKey) -> some View { semantics { $0.label = k.plain } }

    @_disfavoredOverload public func accessibilityLabel<S: StringProtocol>(_ s: S) -> some View {
        semantics { $0.label = String(s) }
    }

    public func accessibilityIdentifier(_ s: String) -> some View { semantics { $0.identifier = s } }

    public func accessibilityValue(_ k: LocalizedStringKey) -> some View { semantics { $0.value = k.plain } }

    public func accessibilityValue(_ t: Text) -> some View { semantics { $0.value = t.plain } }

    @_disfavoredOverload public func accessibilityValue<S: StringProtocol>(_ s: S) -> some View {
        semantics { $0.value = String(s) }
    }

    public func accessibilityHint(_ k: LocalizedStringKey) -> some View { semantics { $0.hint = k.plain } }

    public func accessibilityHint(_ t: Text) -> some View { semantics { $0.hint = t.plain } }

    @_disfavoredOverload public func accessibilityHint<S: StringProtocol>(_ s: S) -> some View {
        semantics { $0.hint = String(s) }
    }

    /// On iOS a screen reader reads this as a hint.
    public func help(_ k: LocalizedStringKey) -> some View { accessibilityHint(k) }

    public func help(_ t: Text) -> some View { accessibilityHint(t) }

    @_disfavoredOverload public func help<S: StringProtocol>(_ s: S) -> some View { accessibilityHint(s) }

    public func accessibilityHidden(_ h: Bool) -> some View { semantics { $0.isHidden = h } }

    public func accessibilityElement(children: AccessibilityChildBehavior = .ignore) -> some View {
        wrap { c, e in
            let x = EffectElement(c, e)
            x.setup = { d, _ in
                guard children != .contain else { return }
                var s = Semantics()
                s.children = children == .combine ? .combined : .ignored
                d.semantics = s
                // Pressing it presses the first button in it.
                d.react = { r in
                    r.activated = { [weak r] in
                        guard let layer = r?.layer else { return }
                        if let button = layer.firstButton { button.activate() } else { layer.superlayer?.activate() }
                    }
                }
            }
            return x
        }
    }

    public func accessibilityAddTraits(_ t: AccessibilityTraits) -> some View {
        semantics {
            $0.isSelected = t.contains(.isSelected)
            $0.isHeader = t.contains(.isHeader)
            $0.trait =
                t.contains(.isLink)
                ? .link
                : t.contains(.isButton)
                    ? .button : t.contains(.isToggle) ? .toggle : t.contains(.isImage) ? .image : nil
        }
    }

    public func accessibilityAction(_ kind: AccessibilityActionKind = .default, _ f: @escaping () -> Void) -> some View
    {
        wrap { c, e in
            let x = EffectElement(c, e)
            x.setup = { d, _ in
                guard kind == .default else { return }
                var s = Semantics()
                s.trait = .button
                d.semantics = s
                d.react = { $0.activated = f }
            }
            return x
        }
    }
}

extension Layer {
    fileprivate var firstButton: Responder? {
        for l in sublayers {
            if let r = l.reaction, r.semantics?.role == .button { return r }
            if let r = l.firstButton { return r }
        }
        return nil
    }
}

extension LayoutElement {
    /// The text a screen reader would read for this element and what it holds.
    var spokenText: String {
        if let text = self as? TextElement { return text.plain }
        return kids.map(\.spokenText).filter { !$0.isEmpty }.joined(separator: " ")
    }
}

/// What these were called before iOS 14.
extension View {
    public func accessibility(label: Text) -> some View { accessibilityLabel(label) }
    public func accessibility(value: Text) -> some View { accessibilityValue(value) }
    public func accessibility(identifier: String) -> some View { accessibilityIdentifier(identifier) }
    public func accessibility(hint: Text) -> some View { accessibilityHint(hint) }
    public func accessibility(addTraits traits: AccessibilityTraits) -> some View { accessibilityAddTraits(traits) }
    public func accessibility(hidden: Bool) -> some View { accessibilityHidden(hidden) }
}
