import CHost

/// Calls into the page.
enum Host {
    static func withUTF8<R>(_ s: String, _ f: (UnsafePointer<UInt8>?, Int32) -> R) -> R {
        var s = s
        return s.withUTF8 { f($0.baseAddress, Int32($0.count)) }
    }
    static func call(_ name: String, _ arg: String = "") {
        withUTF8(name) { n, nl in withUTF8(arg) { a, al in host_call(n, nl, a, al) } }
    }
    static func ask(_ name: String, _ arg: String = "") -> String? {
        let len = withUTF8(name) { n, nl in withUTF8(arg) { a, al in host_ask(n, nl, a, al) } }
        if len < 0 { return nil }
        return String(unsafeUninitializedCapacity: Int(len)) {
            host_take($0.baseAddress)
            return Int(len)
        }
    }
    static func warn(_ s: String) { if warned.insert(s).inserted { call("warn", s) } }
    nonisolated(unsafe) static var warned = Set<String>()
}

func hostString(_ p: UnsafePointer<UInt8>?, _ n: Int32) -> String {
    String(decoding: UnsafeBufferPointer(start: p, count: Int(n)), as: UTF8.self)
}
