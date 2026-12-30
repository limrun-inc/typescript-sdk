public struct EditButton: View {
    public init() {}
    public var body: some View {
        Built { x in
            let e = x.env.editMode
            let on = e?.wrappedValue.isEditing ?? false
            return x.build(
                Button(on ? "Done" : "Edit") { withAnimation { e?.wrappedValue = on ? .inactive : .active } })
        }
    }
}
