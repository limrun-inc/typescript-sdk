extension ProcessInfo {
    /// About as much as a page can use. Packages size their caches by this.
    public var physicalMemory: UInt64 { 2_000_000_000 }
    public enum ThermalState: Int, Sendable { case nominal, fair, serious, critical }
    // The browser does not tell how the device is doing.
    public var thermalState: ThermalState { .nominal }
    public var isLowPowerModeEnabled: Bool { false }
    public var isiOSAppOnMac: Bool { false }
    public var isMacCatalystApp: Bool { false }
    public static let thermalStateDidChangeNotification = Notification.Name(
        "NSProcessInfoThermalStateDidChangeNotification")
}
extension Notification.Name {
    public static let NSProcessInfoPowerStateDidChange = Self("NSProcessInfoPowerStateDidChangeNotification")
    public static let AXAnimatedImagesEnabledDidChange = Self("AXAnimatedImagesEnabledDidChangeNotification")
}

/// Tells the name of the machine, which is the one an iOS simulator gives, and nothing else.
@discardableResult public func sysctlbyname(
    _ name: String, _ value: UnsafeMutableRawPointer?, _ size: UnsafeMutablePointer<Int>?,
    _ newValue: UnsafeMutableRawPointer?, _ newSize: Int
) -> Int32 {
    guard name == "hw.machine", let size else { return -1 }
    let text = Array("arm64".utf8) + [0]
    if let value {
        guard size.pointee >= text.count else { return -1 }
        value.copyMemory(from: text, byteCount: text.count)
    }
    size.pointee = text.count
    return 0
}
