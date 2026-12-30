import SwiftUI

/// Prints an answer of a framework. Numbers in it may differ by a little between iOS and the browser.
func record(_ name: String, _ value: CustomStringConvertible) { print("VALUE \(name) = \(value)") }
func record(_ name: String, _ numbers: [CGFloat]) {
    record(name, numbers.map { String(format: "%.2f", $0) }.joined(separator: " "))
}

/// Shows nothing, and prints what the frameworks around SwiftUI answer.
struct PlatformValues: View {
    var body: some View {
        Text("Values").onAppear {
            recordImageFiles()
            recordTypesetting()
            recordFilters()
            recordFoundation()
            recordConstraints()
        }
        .task { await recordDecodedPixels() }
    }
}
