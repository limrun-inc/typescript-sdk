extension View {
    public func presentationBackgroundInteraction(_ i: PresentationBackgroundInteraction) -> some View { ignored() }

    public func presentationContentInteraction(_ i: PresentationContentInteraction) -> some View { ignored() }

    public func presentationCompactAdaptation(_ a: PresentationAdaptation) -> some View { ignored() }
}

extension View {
    public func popoverTip<T: Tip>(
        _ tip: T?, arrowEdge: Edge? = nil, action: @escaping (Tips.Action) -> Void = { _ in }
    ) -> some View { ignored() }
}
