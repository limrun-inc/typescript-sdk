extension View {
    public func accessibilityAction(named n: LocalizedStringKey, _ f: @escaping () -> Void) -> some View { ignored() }

    @_disfavoredOverload public func accessibilityAction<S: StringProtocol>(named s: S, _ f: @escaping () -> Void)
        -> some View
    { ignored() }

    public func accessibilityFocused(_ on: AccessibilityFocusState<Bool>.Binding) -> some View { ignored() }

    public func accessibilityFocused<Value: Hashable>(
        _ focus: AccessibilityFocusState<Value>.Binding, equals value: Value
    ) -> some View { ignored() }

    public func accessibilityAdjustableAction(_ f: @escaping (AccessibilityAdjustmentDirection) -> Void) -> some View {
        ignored()
    }

    public func accessibilitySortPriority(_ p: Double) -> some View { ignored() }

    public func accessibilityInputLabels(_ k: [LocalizedStringKey]) -> some View { ignored() }

    public func accessibilityShowsLargeContentViewer() -> some View { ignored() }
}
