import CryptoKit
import Foundation

// Key references are opaque and usable only on this Secure Enclave. Never
// accept command line secrets or require a biometric gesture per request.
let input = FileHandle.standardInput.readDataToEndOfFile()
if #available(macOS 26.0, *) {
    do {
        if input.isEmpty {
            guard SecureEnclave.isAvailable else { exit(2) }
            let access = SecAccessControlCreateWithFlags(nil,
                kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly, .privateKeyUsage, nil)!
            let key = try SecureEnclave.MLDSA87.PrivateKey(accessControl: access)
            print(key.dataRepresentation.base64EncodedString())
            print(key.publicKey.rawRepresentation.base64EncodedString())
        } else {
            let parts = String(decoding: input, as: UTF8.self).split(separator: "\n")
            guard parts.count == 2, let ref = Data(base64Encoded: String(parts[0])) else { exit(1) }
            let key = try SecureEnclave.MLDSA87.PrivateKey(dataRepresentation: ref)
            print(try key.signature(for: Data(parts[1].utf8)).base64EncodedString())
        }
    } catch { exit(1) }
} else { exit(2) }
