import Foundation

// A small keychain that lasts as long as the page.

private struct KeychainItem {
    let id = UUID()
    var attributes: [String: Any]
}
nonisolated(unsafe) private var items: [KeychainItem] = []

/// The attributes that tell items apart. Two items may not have all of them in common.
private let identity = [
    kSecClass, kSecAttrService, kSecAttrServer, kSecAttrAccount, kSecAttrAccessGroup, kSecAttrProtocol,
    kSecAttrAuthenticationType, kSecAttrPort, kSecAttrPath, kSecAttrSecurityDomain, kSecAttrSynchronizable,
    kSecAttrApplicationTag,
].map { $0 as String }

private func entries(_ d: CFDictionary) -> [String: Any] { d as NSDictionary as? [String: Any] ?? [:] }
private func text(_ value: Any?) -> String { value.map { "\($0)" } ?? "" }

private func matches(_ item: KeychainItem, _ query: [String: Any]) -> Bool {
    if let id = query[kSecValuePersistentRef as String] as? Data { return id == Data(item.id.uuidString.utf8) }
    return identity.allSatisfy { key in
        guard let wanted = query[key] else { return true }
        if text(wanted) == text(kSecAttrSynchronizableAny) { return true }
        return text(wanted) == text(item.attributes[key])
    }
}
/// What a query wants to know: the data, the attributes or a reference, or several of them in a dictionary.
private func answer(_ item: KeychainItem, _ query: [String: Any]) -> AnyObject? {
    func wants(_ key: CFString) -> Bool { (query[key as String] as? NSNumber)?.boolValue ?? false }
    let data = (item.attributes[kSecValueData as String] as? Data ?? Data()) as NSData
    let reference = Data(item.id.uuidString.utf8) as NSData
    switch (wants(kSecReturnAttributes), wants(kSecReturnData), wants(kSecReturnPersistentRef)) {
    case (false, true, false): return data
    case (false, false, true): return reference
    case (false, false, false): return nil
    case (let all, let withData, let withReference):
        var found = all ? item.attributes : [:]
        found[kSecValueData as String] = withData ? data : nil
        found[kSecValuePersistentRef as String] = withReference ? reference : nil
        return found as NSDictionary
    }
}

@discardableResult public func SecItemAdd(_ item: CFDictionary, _ result: UnsafeMutablePointer<AnyObject?>?) -> OSStatus
{
    let query = entries(item)
    guard query[kSecClass as String] != nil else { return errSecParam }
    guard
        !items.contains(where: { old in
            identity.allSatisfy { text(old.attributes[$0]) == text(query[$0]) }
        })
    else { return errSecDuplicateItem }
    let isAsked = { (key: String) in key.hasPrefix("r_") || key.hasPrefix("m_") || key.hasPrefix("u_") }
    var new = KeychainItem(attributes: query.filter { !isAsked($0.key) })
    new.attributes[kSecAttrCreationDate as String] = Date()
    new.attributes[kSecAttrModificationDate as String] = Date()
    items.append(new)
    result?.pointee = answer(new, query)
    return errSecSuccess
}
@discardableResult public func SecItemDelete(_ query: CFDictionary) -> OSStatus {
    let (before, query) = (items.count, entries(query))
    items.removeAll { matches($0, query) }
    return items.count == before ? errSecItemNotFound : errSecSuccess
}
@discardableResult public func SecItemUpdate(_ query: CFDictionary, _ changes: CFDictionary) -> OSStatus {
    let (query, changes) = (entries(query), entries(changes))
    guard !changes.isEmpty else { return errSecParam }
    let found = items.indices.filter { matches(items[$0], query) }
    for index in found {
        items[index].attributes.merge(changes) { $1 }
        items[index].attributes[kSecAttrModificationDate as String] = Date()
    }
    return found.isEmpty ? errSecItemNotFound : errSecSuccess
}
public func SecItemCopyMatching(_ query: CFDictionary, _ result: UnsafeMutablePointer<AnyObject?>?) -> OSStatus {
    let query = entries(query)
    let found = items.filter { matches($0, query) }
    guard let first = found.first else { return errSecItemNotFound }
    let limit = query[kSecMatchLimit as String]
    let count = text(limit) == text(kSecMatchLimitAll) ? found.count : (limit as? NSNumber)?.intValue
    if let count {
        result?.pointee = found.prefix(count).compactMap { answer($0, query) } as NSArray
    } else {
        result?.pointee = answer(first, query)
    }
    return errSecSuccess
}
public func SecCopyErrorMessageString(_ status: OSStatus, _ reserved: UnsafeMutableRawPointer?) -> CFString? {
    switch status {
    case errSecSuccess: "No error."
    case errSecItemNotFound: "The specified item could not be found in the keychain."
    case errSecDuplicateItem: "The specified item already exists in the keychain."
    default: "OSStatus \(status)" as NSString
    }
}

// MARK: Access

public typealias CFOptionFlags = UInt
public struct SecAccessControlCreateFlags: OptionSet, Sendable {
    public let rawValue: CFOptionFlags
    public init(rawValue: CFOptionFlags) { self.rawValue = rawValue }
    public static let userPresence = Self(rawValue: 1), biometryAny = Self(rawValue: 1 << 1),
        biometryCurrentSet = Self(rawValue: 1 << 3), devicePasscode = Self(rawValue: 1 << 4),
        or = Self(rawValue: 1 << 14), and = Self(rawValue: 1 << 15), privateKeyUsage = Self(rawValue: 1 << 30),
        applicationPassword = Self(rawValue: 1 << 31)
}
/// Every item in a page can be read without a face or a passcode.
public final class SecAccessControl: NSObject, @unchecked Sendable {}
public func SecAccessControlCreateWithFlags(
    _ allocator: CFAllocator?, _ protection: CFTypeRef, _ flags: SecAccessControlCreateFlags,
    _ error: UnsafeMutablePointer<Unmanaged<CFError>?>?
) -> SecAccessControl? { SecAccessControl() }

// Passwords shared with a web site need the site's agreement, so there are none.
public func SecAddSharedWebCredential(
    _ site: CFString, _ account: CFString, _ password: CFString?, _ done: @escaping (CFError?) -> Void
) { done(nil) }
public func SecRequestSharedWebCredential(
    _ site: CFString?, _ account: CFString?, _ done: @escaping (CFArray?, CFError?) -> Void
) { done(NSArray(), nil) }
public func SecCreateSharedWebCredentialPassword() -> CFString? {
    let letters = Array("abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789")
    return (0..<4).map { _ in String((0..<3).map { _ in letters.randomElement()! }) }.joined(separator: "-") as NSString
}
