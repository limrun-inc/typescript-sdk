import CryptoKit
import SwiftUI

/// Everything here has the same result each time, so the web can be compared with a Mac.
private func results() throws -> [String] {
    func hex(_ bytes: some Sequence<UInt8>) -> String { bytes.map { String(format: "%02x", $0) }.joined() }
    let mine = try Curve25519.KeyAgreement.PrivateKey(rawRepresentation: Data(1...32))
    let theirs = try Curve25519.KeyAgreement.PrivateKey(rawRepresentation: Data(33...64))
    let key = try mine.sharedSecretFromKeyAgreement(with: theirs.publicKey).hkdfDerivedSymmetricKey(
        using: SHA256.self, salt: Data("salt".utf8), sharedInfo: Data("info".utf8), outputByteCount: 32)
    let text = Data("Attack at dawn".utf8)
    let nonce = Data(0..<12)
    let box = try ChaChaPoly.seal(text, using: key, nonce: .init(data: nonce), authenticating: Data([7]))
    let gcm = try AES.GCM.seal(text, using: key, nonce: .init(data: nonce))
    var broken = gcm.combined!
    broken[20] ^= 1
    let signer = try Curve25519.Signing.PrivateKey(rawRepresentation: Data(1...32))
    let curve = P256.Signing.PrivateKey()
    let isSigned = curve.publicKey.isValidSignature(try curve.signature(for: text), for: text)
    return [
        "Hash " + hex(CryptoKit.SHA256.hash(data: text)).prefix(16),
        "Public " + hex(mine.publicKey.rawRepresentation).prefix(16),
        "Key " + key.withUnsafeBytes { hex($0) }.prefix(16),
        "ChaCha " + hex(box.combined.suffix(30)).prefix(24),
        "AES " + hex(gcm.combined!.suffix(30)).prefix(24),
        "HMAC " + hex(HMAC<SHA256>.authenticationCode(for: text, using: key)).prefix(16),
        "Opened " + String(decoding: try ChaChaPoly.open(box, using: key, authenticating: Data([7])), as: UTF8.self),
        "Broken opens: \((try? AES.GCM.open(.init(combined: broken), using: key)) != nil)",
        "Signer " + hex(signer.publicKey.rawRepresentation).prefix(16),
        "Signed: \(isSigned)",
    ]
}

@main struct Sealing: App {
    var body: some Scene {
        WindowGroup {
            VStack(alignment: .leading) {
                ForEach((try? results()) ?? ["Failed"], id: \.self) { Text($0) }
            }
        }
    }
}
