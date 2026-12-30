public struct Anchor<Value> {
    let read: () -> Value
    public struct Source { let get: (CGRect) -> Value }
}

extension Anchor.Source where Value == CGRect { public static var bounds: Self { .init { $0 } } }

extension Anchor.Source where Value == CGPoint {
    public static var center: Self { .init { CGPoint(x: $0.midX, y: $0.midY) } }
    public static var top: Self { .init { CGPoint(x: $0.midX, y: $0.minY) } }
    public static var bottom: Self { .init { CGPoint(x: $0.midX, y: $0.maxY) } }
}
