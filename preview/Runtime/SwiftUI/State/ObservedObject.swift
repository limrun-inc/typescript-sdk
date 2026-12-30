@dynamicMemberLookup public struct _ObjectWrapper<ObjectType: AnyObject> {
    let o: ObjectType
    public subscript<T>(dynamicMember kp: ReferenceWritableKeyPath<ObjectType, T>) -> Binding<T> {
        let o = o
        return Binding(get: { o[keyPath: kp] }, set: { o[keyPath: kp] = $0 })
    }
}

@propertyWrapper public struct StateObject<ObjectType: ObservableObject>: DynamicProperty, GraphConnected {
    /// Makes the object when someone first asks, unless the view's place has one.
    private final class Holder {
        let make: () -> ObjectType
        lazy var box = StateBox(make())
        init(_ make: @escaping () -> ObjectType) { self.make = make }
    }
    private let holder: Holder
    public init(wrappedValue: @autoclosure @escaping () -> ObjectType) { holder = Holder(wrappedValue) }
    public var wrappedValue: ObjectType { holder.box.v }
    public var projectedValue: _ObjectWrapper<ObjectType> { .init(o: wrappedValue) }
    func connect(_ ctx: _BuildContext, _ slot: Int) {
        if let known = ctx.node.slots[slot] as? StateBox<ObjectType> {
            holder.box = known
        } else {
            ctx.node.slots[slot] = holder.box
            holder.box.takeKept(slot, of: ctx.node)
        }
        wrappedValue.listen(ctx, slot)
    }
}

@propertyWrapper public struct ObservedObject<ObjectType: ObservableObject>: DynamicProperty, GraphConnected {
    public typealias Wrapper = _ObjectWrapper<ObjectType>
    public var wrappedValue: ObjectType
    public init(wrappedValue: ObjectType) { self.wrappedValue = wrappedValue }
    public init(initialValue: ObjectType) { wrappedValue = initialValue }
    public var projectedValue: _ObjectWrapper<ObjectType> { .init(o: wrappedValue) }
    func connect(_ ctx: _BuildContext, _ slot: Int) { wrappedValue.listen(ctx, slot) }
}

@propertyWrapper public struct EnvironmentObject<ObjectType: ObservableObject>: DynamicProperty, GraphConnected {
    let r = Ref<ObjectType?>(nil)
    public init() {}
    public var wrappedValue: ObjectType {
        guard let o = r.v else {
            fatalError(
                "No ObservableObject of type \(ObjectType.self) found. Add .environmentObject(_:) to an ancestor view.")
        }
        return o
    }
    public var projectedValue: _ObjectWrapper<ObjectType> { .init(o: wrappedValue) }
    func connect(_ ctx: _BuildContext, _ slot: Int) {
        r.v = ctx.env.objects[ObjectIdentifier(ObjectType.self)] as? ObjectType
        r.v?.listen(ctx, slot)
    }
}
