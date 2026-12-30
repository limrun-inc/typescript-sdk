// Core Foundation's names for what Foundation has. On Apple's systems both are the same objects too.
public typealias CFTypeRef = AnyObject
public typealias CFString = NSString
public typealias CFMutableString = NSMutableString
public typealias CFData = NSData
public typealias CFMutableData = NSMutableData
public typealias CFDictionary = NSDictionary
public typealias CFMutableDictionary = NSMutableDictionary
public typealias CFArray = NSArray
public typealias CFMutableArray = NSMutableArray
public typealias CFNumber = NSNumber
public typealias CFBoolean = NSNumber
public typealias CFURL = NSURL
public typealias CFError = NSError
public typealias CFAttributedString = NSAttributedString
public typealias CFMutableAttributedString = NSMutableAttributedString
public typealias CFCharacterSet = NSCharacterSet
public typealias CFIndex = Int
public typealias CFTimeInterval = Double

public final class CFAllocator: Sendable {}
public let kCFAllocatorDefault: CFAllocator? = nil
nonisolated(unsafe) public let kCFBooleanTrue: CFBoolean! = NSNumber(value: true)
nonisolated(unsafe) public let kCFBooleanFalse: CFBoolean! = NSNumber(value: false)

public struct CFRange: Equatable, Sendable {
    public var location: CFIndex, length: CFIndex
    public init() { (location, length) = (0, 0) }
    public init(location: CFIndex, length: CFIndex) {
        self.location = location
        self.length = length
    }
}
public func CFRangeMake(_ location: CFIndex, _ length: CFIndex) -> CFRange { .init(location: location, length: length) }
public func CFArrayGetCount(_ array: CFArray!) -> CFIndex { array.count }
public func CFStringGetLength(_ string: CFString!) -> CFIndex { string.length }
public func CFAttributedStringGetLength(_ string: CFAttributedString!) -> CFIndex { string.length }
public func CFDataGetLength(_ data: CFData!) -> CFIndex { data.length }

extension CGFloat: @retroactive _ObjectiveCBridgeable {
    // Without this, `number as? CGFloat` fails for a number in a dictionary.
    public func _bridgeToObjectiveC() -> NSNumber { NSNumber(value: Double(self)) }
    public static func _forceBridgeFromObjectiveC(_ number: NSNumber, result: inout CGFloat?) {
        result = CGFloat(number.doubleValue)
    }
    public static func _conditionallyBridgeFromObjectiveC(_ number: NSNumber, result: inout CGFloat?) -> Bool {
        result = CGFloat(number.doubleValue)
        return true
    }
    public static func _unconditionallyBridgeFromObjectiveC(_ number: NSNumber?) -> CGFloat {
        CGFloat(number?.doubleValue ?? 0)
    }
}
extension CGFloat { public init(truncating number: NSNumber) { self.init(number.doubleValue) } }
public typealias NSInteger = Int
public typealias NSUInteger = UInt
public typealias CFAbsoluteTime = Double
public func CFAbsoluteTimeGetCurrent() -> CFAbsoluteTime { Date().timeIntervalSinceReferenceDate }
public func CFDataCreateMutable(_ allocator: CFAllocator?, _ capacity: CFIndex) -> CFMutableData! { NSMutableData() }
public func CFErrorGetDomain(_ error: CFError!) -> CFString! { error.domain as NSString }
public func CFErrorGetCode(_ error: CFError!) -> CFIndex { error.code }
public func CFErrorCopyUserInfo(_ error: CFError!) -> CFDictionary! { error.userInfo as NSDictionary }
public let kCFBundleVersionKey: CFString! = "CFBundleVersion"
public let kCFBundleNameKey: CFString! = "CFBundleName"
public let kCFBundleIdentifierKey: CFString! = "CFBundleIdentifier"
