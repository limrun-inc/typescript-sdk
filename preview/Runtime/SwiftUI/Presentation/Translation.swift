extension View {
    /// iOS shows its own translation of the text. A page has no translator, so it closes again.
    public func translationPresentation(
        isPresented: Binding<Bool>, text: String, attachmentAnchor: PopoverAttachmentAnchor = .rect,
        arrowEdge: Edge = .top, replacementAction: ((String) -> Void)? = nil
    ) -> some View {
        onChange(of: isPresented.wrappedValue) { _, isShown in
            guard isShown else { return }
            Host.warn("The preview cannot translate text")
            isPresented.wrappedValue = false
        }
    }
}
