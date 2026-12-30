import SwiftUI

/// Prints how large views are at the text size of the page.
struct TextSizesView: View {
    @ScaledMetric private var body10 = 10.0
    @ScaledMetric(relativeTo: .largeTitle) private var title33 = 33.0
    @ScaledMetric(relativeTo: .caption) private var caption7 = 7.0
    private var hello: Text { Text("Hello") }

    var body: some View {
        VStack {
            line("scaled \(rounded(body10)) \(rounded(title33)) \(rounded(caption7))")
            Measured("body") { hello }
            Measured("two lines") { Text("Hello\nyou") }
            Measured("size 20") { hello.font(.system(size: 20)) }
            Measured("Georgia") { hello.font(.custom("Georgia", size: 20)) }
            Measured("Georgia fixed") { hello.font(.custom("Georgia", fixedSize: 20)) }
            Measured("limited") { hello.dynamicTypeSize(.small ... .xLarge) }
            Measured("bordered") { Button("Go") {}.buttonStyle(.bordered) }
            Measured("field", width: 300) { TextField("a", text: .constant("")).textFieldStyle(.roundedBorder) }
            Measured("toggle", width: 300) { Toggle("Go", isOn: .constant(true)) }
        }
    }
}

private func rounded(_ n: Double) -> String { String(format: "%.2f", n) }
@MainActor private func line(_ text: String) -> some View { Text(text).font(.system(size: 12)) }

private struct Measured<Content: View>: View {
    let name: String, width: CGFloat?, content: Content
    @State private var size = CGSize.zero
    init(_ name: String, width: CGFloat? = nil, @ViewBuilder content: () -> Content) {
        (self.name, self.width, self.content) = (name, width, content())
    }
    var body: some View {
        line("\(name) \(rounded(size.width)) \(rounded(size.height))")
            .background {
                content.fixedSize(horizontal: width == nil, vertical: true).frame(width: width)
                    .onGeometryChange(for: CGSize.self, of: \.size) { size = $0 }.hidden()
            }
    }
}

#Preview { TextSizesView() }
