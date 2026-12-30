import AppKit

/// Chrome, or a browser built on it, without a window, so that the command line can use the app while nobody looks at a page.
struct HiddenBrowser {
    struct Problem: Error, CustomStringConvertible { let description: String }

    private let process = Process()
    /// Chrome quits when this closes, so it never outlives the server, however the server ends.
    private let lifeline = Pipe()

    init(showing address: String, profile: URL) throws {
        guard let chrome = Self.executable else {
            throw Problem(
                description: "there is no Chrome, Edge, Brave or Chromium. Install one, or set CHROME to its path.")
        }
        guard FileManager.default.isExecutableFile(atPath: chrome) else {
            throw Problem(description: "there is no browser at \(chrome).")
        }
        // Chrome reads the lifeline as file 3 and writes to file 4, which Process alone cannot set.
        process.executableURL = URL(fileURLWithPath: "/bin/sh")
        process.arguments = [
            "-c", #"exec "$0" "$@" 3<&0 4>&1"#, chrome,
            "--headless=new", "--remote-debugging-pipe", "--user-data-dir=" + profile.path, "--no-first-run",
            "--no-default-browser-check", "--window-size=900,1100", "--force-device-scale-factor=2",
            // Chrome would otherwise wait for someone to let it into the keychain.
            "--use-mock-keychain",
            // Chrome takes WebGPU away from a page after a few crashes of the graphics process.
            "--disable-gpu-process-crash-limit", "--disable-domain-blocking-for-3d-apis",
            address,
        ]
        process.standardInput = lifeline
        process.standardOutput = FileHandle.nullDevice
        process.standardError = FileHandle.nullDevice
        try process.run()
    }

    private static var executable: String? {
        if let given = ProcessInfo.processInfo.environment["CHROME"] { return given }
        let known = [
            "com.google.Chrome", "org.chromium.Chromium", "com.microsoft.edgemac", "com.brave.Browser",
            "net.imput.helium", "com.google.chrome.for.testing",
        ]
        for name in known {
            if let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: name) {
                return Bundle(url: app)?.executablePath
            }
        }
        return nil
    }
}
