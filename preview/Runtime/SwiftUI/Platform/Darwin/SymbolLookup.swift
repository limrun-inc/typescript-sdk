// Finds variables of C by their names, as packages do that use what a library does not declare. The compiler exports
// every name that a file with `dlsym` mentions.

public let RTLD_LAZY: Int32 = 1
public let RTLD_NOW: Int32 = 2
public let RTLD_LOCAL: Int32 = 4
public let RTLD_GLOBAL: Int32 = 8
nonisolated(unsafe) public let RTLD_DEFAULT = UnsafeMutableRawPointer(bitPattern: -2)

/// Only the app itself can be opened.
public func dlopen(_ path: UnsafePointer<CChar>?, _ mode: Int32) -> UnsafeMutableRawPointer? {
    path == nil ? RTLD_DEFAULT : nil
}
@discardableResult public func dlclose(_ handle: UnsafeMutableRawPointer?) -> Int32 { 0 }
public func dlerror() -> UnsafeMutablePointer<CChar>? { nil }
/// Functions are not found, only variables.
public func dlsym(_ handle: UnsafeMutableRawPointer?, _ name: UnsafePointer<CChar>) -> UnsafeMutableRawPointer? {
    Host.ask("symbol", String(cString: name)).flatMap { UInt($0) }.flatMap { UnsafeMutableRawPointer(bitPattern: $0) }
}
