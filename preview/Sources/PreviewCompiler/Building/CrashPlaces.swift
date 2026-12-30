import Foundation

/// Tells where in the sources an app was when it stopped.
public struct CrashPlaces {
    let toolchain: Toolchain
    /// The app, with its lines.
    let wasm: URL

    public init(_ wasm: URL, toolchain: Toolchain) {
        self.wasm = wasm
        self.toolchain = toolchain
    }

    /// The lines of the app and its packages, such as `Detail.swift:12`, the innermost first.
    /// - Parameter addresses: Bytes from the start of the file, as browsers list them.
    public func lines(at addresses: [Int]) throws -> [String] {
        let start = Self.startOfCode(in: try Data(contentsOf: wasm, options: .mappedIfSafe))
        guard let start, !addresses.isEmpty else { return [] }
        // The lines are kept by their distance from the start of the code.
        let places = addresses.filter { $0 >= start }.map { "0x" + String($0 - start, radix: 16) }
        let symbolizer = toolchain.home.appendingPathComponent(".toolchain/usr/bin/llvm-symbolizer")
        let found = try toolchain.run(["--obj", wasm.path, "--functions=none"] + places, with: symbolizer).output
        var lines: [String] = []
        for match in found.matches(of: /\/([^\/\n]+\.swift):([1-9]\d*)/) {
            let line = "\(match.1):\(match.2)"
            if !lines.contains(line) { lines.append(line) }
        }
        return lines
    }

    /// Where the section with the functions begins.
    private static func startOfCode(in file: Data) -> Int? {
        var place = 8
        while place < file.count {
            let section = file[place]
            place += 1
            var (length, shift) = (0, 0)
            while place < file.count {
                let byte = Int(file[place])
                place += 1
                length |= (byte & 0x7F) << shift
                shift += 7
                if byte < 0x80 { break }
            }
            if section == 10 { return place }
            place += length
        }
        return nil
    }
}
