@propertyWrapper public struct Namespace: DynamicProperty, GraphConnected {
    public struct ID: Hashable, Sendable { let n: Int }
    let r = Ref(0)
    public init() {}
    public var wrappedValue: ID { ID(n: r.v) }
    func connect(_ ctx: _BuildContext, _ slot: Int) { r.v = ctx.node.id * 100 + slot }
}
