/// CryptoKit's keys and ciphers. The runtime has its hashes, which many apps use. For the rest, apps get the package in
/// which Apple publishes the same API for other systems. It takes seconds to build, so only those that need it do.
enum Encryption {
    static let module = "Crypto"
    /// With the package that it uses, so that every Mac gets the same versions.
    static let packages = [
        PackageReference.remote("https://github.com/apple/swift-crypto.git", "exact: \"5.4.0\""),
        PackageReference.remote("https://github.com/apple/swift-asn1.git", "exact: \"1.8.1\""),
    ]

    /// Whether a file imports CryptoKit, or something of it, and names a key or a cipher.
    static func isUsed(in source: String) -> Bool {
        // For Swift, the point in `CryptoKit.AES` ends no word otherwise.
        source.contains(/import\s+(\w+\s+)?CryptoKit\b/.wordBoundaryKind(.simple))
            && source.contains(
                /\b(SymmetricKey|AES|ChaChaPoly|HMAC|HKDF|HPKE|P256|P384|P521|Curve25519|SharedSecret|MLKEM\d+|MLDSA\d+|XWing\w+)\b/
                    .wordBoundaryKind(.simple))
    }
}
