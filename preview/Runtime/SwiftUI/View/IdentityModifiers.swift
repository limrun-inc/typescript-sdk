extension View {
    public func id<I: Hashable>(_ i: I) -> some View {
        let me = self
        return Built { c in
            let e = me._build(c.child(.id(AnyHashable(i)), Self.self))
            if let f = e.first {
                Session.shared.scrollTargets[AnyHashable(i)] = f.domID
                f.traits.anchors.append(AnyHashable(i))
                f.traits.scrollID = AnyHashable(i)
            }
            return e
        }
    }

    public func tag<T: Hashable>(_ t: T, includeOptional: Bool = true) -> some View {
        trait {
            $0.tag = plainHash(t)
            $0.implicitTag = false
        }
    }
}
