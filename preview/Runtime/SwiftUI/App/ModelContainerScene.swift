extension Scene {
    public func modelContext(_ context: ModelContext) -> some Scene { environment(\.modelContext, context) }
    public func modelContainer(_ container: ModelContainer) -> some Scene { modelContext(container.main) }
    public func modelContainer(
        for type: any PersistentModel.Type, inMemory: Bool = false, isAutosaveEnabled: Bool = true,
        isUndoEnabled: Bool = false, onSetup: (Result<ModelContainer, any Error>) -> Void = { _ in }
    ) -> some Scene { modelContainer(.shared([type], isAutosaveEnabled, onSetup)) }
    public func modelContainer(
        for types: [any PersistentModel.Type], inMemory: Bool = false, isAutosaveEnabled: Bool = true,
        isUndoEnabled: Bool = false, onSetup: (Result<ModelContainer, any Error>) -> Void = { _ in }
    ) -> some Scene { modelContainer(.shared(types, isAutosaveEnabled, onSetup)) }
}
