import SwiftUI
import UIKit

/// UIKit views that are offered no size, so they say how large they are.
@main struct OwnSizesApp: App {
    var body: some Scene {
        WindowGroup {
            VStack {
                Sized("Label") { Made(of: label).fixedSize() }
                Sized("Empty") { Made(of: { UIView() }).fixedSize() }
                ScrollView { Sized("Scrolled") { Made(of: label) } }.frame(height: 80)
            }
        }
    }
    private func label() -> UIView {
        let label = UILabel()
        label.text = "Label"
        return label
    }
}

struct Made: UIViewRepresentable {
    let make: @MainActor () -> UIView
    init(of make: @escaping @MainActor () -> UIView) { self.make = make }
    func makeUIView(context: Context) -> UIView { make() }
    func updateUIView(_ view: UIView, context: Context) {}
}

/// Writes below a view how large it is.
struct Sized<Content: View>: View {
    let name: String, content: Content
    @State private var size = CGSize.zero
    init(_ name: String, @ViewBuilder _ content: () -> Content) { (self.name, self.content) = (name, content()) }
    var body: some View {
        VStack {
            content.onGeometryChange(for: CGSize.self) {
                $0.size
            } action: {
                size = $0
            }
            Text("\(name) \(Int(size.width.rounded())) by \(Int(size.height.rounded()))")
        }
    }
}
