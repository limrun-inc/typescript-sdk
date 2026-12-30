/// CryptoKit's keys and ciphers. The runtime has its hashes, which many apps use. For the rest, apps get the package in
/// which Apple publishes the same API for other systems. It takes seconds to build, so only those that need it do.
enum Encryption {
    static let module = "Crypto"
    static let package = PackageReference.remote("https://github.com/apple/swift-crypto.git", "exact: \"5.4.0\"")

    static func isUsed(in source: String) -> Bool {
        source.contains("import CryptoKit")
            && source.contains(
                /\b(SymmetricKey|AES|ChaChaPoly|HMAC|HKDF|HPKE|P256|P384|P521|Curve25519|SharedSecret)\b/)
    }
}
