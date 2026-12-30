extension View {
    public func environment<V>(_ kp: WritableKeyPath<EnvironmentValues, V>, _ v: V) -> some View {
        env { $0[keyPath: kp] = v }
    }

    public func environment<T: AnyObject & Observable>(_ o: T?) -> some View {
        env { $0.objects[ObjectIdentifier(T.self)] = o }
    }

    public func environmentObject<T: ObservableObject>(_ o: T) -> some View {
        env { $0.objects[ObjectIdentifier(T.self)] = o }
    }

    public func transformEnvironment<V>(
        _ kp: WritableKeyPath<EnvironmentValues, V>, transform: @escaping (inout V) -> Void
    ) -> some View { env { transform(&$0[keyPath: kp]) } }
}
