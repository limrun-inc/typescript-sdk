@propertyWrapper public struct AppStorage<Value>: DynamicProperty {
    let get: () -> Value, set: (Value) -> Void
    private init(
        _ key: String, _ store: UserDefaults?, _ first: Value, _ read: @escaping (Any) -> Value?,
        _ written: @escaping (Value) -> Any?
    ) {
        let store = store ?? .standard
        get = { store.show(key).flatMap(read) ?? first }
        set = { store.set(written($0), forKey: key) }
    }
    /// For what a property list holds as it is.
    private init(_ key: String, _ store: UserDefaults?, _ first: Value) {
        self.init(key, store, first, { $0 as? Value }, { $0 })
    }
    public var wrappedValue: Value {
        get { get() }
        nonmutating set { set(newValue) }
    }
    public var projectedValue: Binding<Value> { Binding(get: get, set: set) }

    public init(wrappedValue: Value, _ key: String, store: UserDefaults? = nil) where Value == Bool {
        self.init(key, store, wrappedValue, { ($0 as? NSNumber)?.boolValue }, { $0 })
    }
    public init(wrappedValue: Value, _ key: String, store: UserDefaults? = nil) where Value == Int {
        self.init(key, store, wrappedValue, { ($0 as? NSNumber)?.intValue }, { $0 })
    }
    public init(wrappedValue: Value, _ key: String, store: UserDefaults? = nil) where Value == Double {
        self.init(key, store, wrappedValue, { ($0 as? NSNumber)?.doubleValue }, { $0 })
    }
    public init(wrappedValue: Value, _ key: String, store: UserDefaults? = nil) where Value == String {
        self.init(key, store, wrappedValue)
    }
    public init(wrappedValue: Value, _ key: String, store: UserDefaults? = nil) where Value == Data {
        self.init(key, store, wrappedValue)
    }
    public init(wrappedValue: Value, _ key: String, store: UserDefaults? = nil) where Value == Date {
        self.init(key, store, wrappedValue)
    }
    public init(wrappedValue: Value, _ key: String, store: UserDefaults? = nil) where Value == URL {
        let store = store ?? .standard
        get = {
            _ = store.show(key)
            return store.url(forKey: key) ?? wrappedValue
        }
        set = { store.set($0, forKey: key) }
    }
    public init(wrappedValue: Value, _ key: String, store: UserDefaults? = nil)
    where Value: RawRepresentable, Value.RawValue == String {
        self.init(key, store, wrappedValue, { ($0 as? String).flatMap(Value.init(rawValue:)) }, { $0.rawValue })
    }
    public init(wrappedValue: Value, _ key: String, store: UserDefaults? = nil)
    where Value: RawRepresentable, Value.RawValue == Int {
        self.init(
            key, store, wrappedValue, { ($0 as? NSNumber).flatMap { Value(rawValue: $0.intValue) } }, { $0.rawValue })
    }

    public init(_ key: String, store: UserDefaults? = nil) where Value == String? {
        self.init(key, store, nil, { .some($0 as? String) }, { $0 })
    }
    public init(_ key: String, store: UserDefaults? = nil) where Value == Int? {
        self.init(key, store, nil, { .some(($0 as? NSNumber)?.intValue) }, { $0 })
    }
    public init(_ key: String, store: UserDefaults? = nil) where Value == Double? {
        self.init(key, store, nil, { .some(($0 as? NSNumber)?.doubleValue) }, { $0 })
    }
    public init(_ key: String, store: UserDefaults? = nil) where Value == Bool? {
        self.init(key, store, nil, { .some(($0 as? NSNumber)?.boolValue) }, { $0 })
    }
    public init(_ key: String, store: UserDefaults? = nil) where Value == Data? {
        self.init(key, store, nil, { .some($0 as? Data) }, { $0 })
    }
    public init(_ key: String, store: UserDefaults? = nil) where Value == Date? {
        self.init(key, store, nil, { .some($0 as? Date) }, { $0 })
    }
    public init<R: RawRepresentable>(_ key: String, store: UserDefaults? = nil)
    where Value == R?, R.RawValue == String {
        self.init(key, store, nil, { .some(($0 as? String).flatMap(R.init(rawValue:))) }, { $0?.rawValue })
    }
}

public typealias SceneStorage = AppStorage
