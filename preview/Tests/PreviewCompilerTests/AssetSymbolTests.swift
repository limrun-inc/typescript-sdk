import Testing

@testable import PreviewCompiler

/// The names are those that `actool --generate-swift-asset-symbols` of Xcode 27 wrote for the same assets.
@Suite struct AssetSymbolTests {
    @Test(arguments: [
        ("AccentRed", "accentRed"), ("Hello World", "helloWorld"), ("hello-world", "helloWorld"),
        ("URLIcon", "urlIcon"), ("my URL", "myURL"), ("HELLO World", "helloWorld"), ("A-b", "aB"),
        ("HWS", "HWS"), ("FOO_BAR", "FOO_BAR"), ("A B", "A_B"), ("H2O", "H_2_O"), ("IMG_0042", "IMG_0042"),
        ("HTTP2Server", "http2Server"), ("photo6x", "photo6X"), ("v1.2", "v12"), ("2cool", "_2Cool"), ("3D", "_3_D"),
        ("FooImage", "foo"), ("my image", "my"), ("HWSImage", "HWS"), ("Image", "image"), ("fooimage", "fooimage"),
        ("Image 7", "image7"), ("caf\u{e9} bar", "caf\u{e9}Bar"),
    ])
    func namesAreThoseOfXcode(asset: String, name: String) {
        #expect(AssetSymbol.name(for: asset, dropping: "Image") == name)
    }
}
