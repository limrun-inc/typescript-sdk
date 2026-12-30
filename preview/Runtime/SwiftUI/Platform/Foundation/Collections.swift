extension RangeReplaceableCollection where Self: MutableCollection {
    public mutating func remove(atOffsets o: IndexSet) {
        let a = enumerated().filter { !o.contains($0.offset) }.map(\.element)
        replaceSubrange(startIndex..<endIndex, with: a)
    }
}

extension MutableCollection {
    public mutating func move(fromOffsets s: IndexSet, toOffset d: Int) {
        var a = Array(self)
        let m = s.map { a[$0] }
        let at = d - s.count(in: 0..<d)
        for i in s.reversed() { a.remove(at: i) }
        a.insert(contentsOf: m, at: at)
        var i = startIndex
        for x in a {
            self[i] = x
            formIndex(after: &i)
        }
    }
}
extension NSArray {
    public convenience init?(contentsOfFile path: String) {
        guard let list = propertyList(path) as? [Any] else { return nil }
        self.init(array: list)
    }
}
extension NSDictionary {
    public convenience init?(contentsOfFile path: String) {
        guard let list = propertyList(path) as? [String: Any] else { return nil }
        self.init(dictionary: list)
    }
}
private func propertyList(_ path: String) -> Any? {
    FileManager.default.contents(atPath: path).flatMap {
        try? PropertyListSerialization.propertyList(from: $0, format: nil)
    }
}
