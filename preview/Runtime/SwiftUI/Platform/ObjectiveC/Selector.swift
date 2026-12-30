/// The name of a method, and how to call it. There is no Objective-C to look methods up in, so the compiler writes
/// `#selector(Clock.tick)` as `Selector("tick", Clock.tick)`.
public struct Selector: Hashable, CustomStringConvertible, @unchecked Sendable {
    public let description: String
    private let call: (@MainActor (AnyObject, Any?, Any?) -> Void)?
    public init(_ name: String) {
        description = name
        call = nil
    }
    public init<T: AnyObject, R>(_ name: String, _ method: @escaping @MainActor (T) -> @MainActor () -> R) {
        description = name
        call = { target, _, _ in if let target = target as? T { _ = method(target)() } }
    }
    public init<T: AnyObject, A, R>(_ name: String, _ method: @escaping @MainActor (T) -> @MainActor (A) -> R) {
        description = name
        call = { target, a, _ in if let target = target as? T, let a = a as? A { _ = method(target)(a) } }
    }
    public init<T: AnyObject, A, B, R>(_ name: String, _ method: @escaping @MainActor (T) -> @MainActor (A, B) -> R) {
        description = name
        call = { target, a, b in
            if let target = target as? T, let a = a as? A, let b = b as? B { _ = method(target)(a, b) }
        }
    }
    public static func == (a: Selector, b: Selector) -> Bool { a.description == b.description }
    public func hash(into h: inout Hasher) { h.combine(description) }

    @MainActor func perform(on target: Any?, _ a: Any? = nil, _ b: Any? = nil) {
        guard let target = target as AnyObject? else { return }
        guard let call else { return Host.warn("The method \(description) cannot be found by its name in the preview") }
        call(target, a, b)
    }
}
public func NSSelectorFromString(_ name: String) -> Selector { Selector(name) }
public func NSStringFromSelector(_ selector: Selector) -> String { selector.description }

/// A class can have its own `value(forKey:)` only if the general one is not in an extension of its parent.
public protocol _KeyedObject: AnyObject {}
extension NSObject: _KeyedObject {}
extension _KeyedObject {
    /// Swift alone cannot find a property by its name.
    public func value(forKey key: String) -> Any? {
        Host.warn("The property \(key) cannot be found by its name in the preview")
        return nil
    }
}
extension NSObject {
    public class func responds(to selector: Selector!) -> Bool { false }
    public class func perform(_ selector: Selector!) -> Unmanaged<AnyObject>! { nil }
    public func responds(to selector: Selector!) -> Bool { false }
    /// Never has an answer, since methods here do not say what they return.
    @MainActor @discardableResult public func perform(_ selector: Selector!, with argument: Any? = nil)
        -> Unmanaged<AnyObject>!
    {
        selector.perform(on: self, argument)
        return nil
    }
}
