import Foundation

// Nothing observes keys by name in a page.
extension NSObject {
    public func willChangeValue(forKey key: String) {}
    public func didChangeValue(forKey key: String) {}
}
