/// The models that match, read again with every render.
@MainActor @preconcurrency @propertyWrapper
public struct Query<Element: PersistentModel, Result>: DynamicProperty, GraphConnected {
    private let descriptor: FetchDescriptor<Element>, context = Ref<ModelContext?>(nil)
    // Not among the others below, because Swift lets `Notes()` leave out a query only if it finds this one here.
    public init() { descriptor = .init() }
    public var modelContext: ModelContext { context.v ?? EnvironmentValues().modelContext }
    public var fetchError: (any Error)? { nil }
    public var wrappedValue: Result { ((try? modelContext.fetch(descriptor)) ?? []) as! Result }
    func connect(_ ctx: _BuildContext, _ slot: Int) { context.v = ctx.env.modelContext }
}

extension Query where Result == [Element] {
    public init(_ descriptor: FetchDescriptor<Element>, animation: Animation? = nil) { self.descriptor = descriptor }
    public init(_ descriptor: FetchDescriptor<Element>, transaction: Transaction) { self.descriptor = descriptor }
    public init(
        filter: Predicate<Element>? = nil, sort: [SortDescriptor<Element>] = [], animation: Animation? = nil
    ) { descriptor = .init(predicate: filter, sortBy: sort) }
    public init<V: Comparable>(
        filter: Predicate<Element>? = nil, sort: KeyPath<Element, V> & Sendable, order: SortOrder = .forward,
        animation: Animation? = nil
    ) { descriptor = .init(predicate: filter, sortBy: [SortDescriptor(sort, order: order)]) }
    public init<V: Comparable>(
        filter: Predicate<Element>? = nil, sort: KeyPath<Element, V?> & Sendable, order: SortOrder = .forward,
        animation: Animation? = nil
    ) { descriptor = .init(predicate: filter, sortBy: [SortDescriptor(sort, order: order)]) }
}

private struct ModelContextKey: EnvironmentKey {
    /// Views outside of any container see no models.
    nonisolated(unsafe) static let defaultValue = ModelContext(try! ModelContainer(for: Schema([]), configurations: []))
}
extension EnvironmentValues {
    public var modelContext: ModelContext {
        get { self[ModelContextKey.self] }
        set { self[ModelContextKey.self] = newValue }
    }
}

extension View {
    public func modelContext(_ context: ModelContext) -> some View { environment(\.modelContext, context) }
    public func modelContainer(_ container: ModelContainer) -> some View { modelContext(container.main) }
    public func modelContainer(
        for type: any PersistentModel.Type, inMemory: Bool = false, isAutosaveEnabled: Bool = true,
        isUndoEnabled: Bool = false, onSetup: (Result<ModelContainer, any Error>) -> Void = { _ in }
    ) -> some View { modelContainer(.shared([type], isAutosaveEnabled, onSetup)) }
    public func modelContainer(
        for types: [any PersistentModel.Type], inMemory: Bool = false, isAutosaveEnabled: Bool = true,
        isUndoEnabled: Bool = false, onSetup: (Result<ModelContainer, any Error>) -> Void = { _ in }
    ) -> some View { modelContainer(.shared(types, isAutosaveEnabled, onSetup)) }
}
