import SwiftUI
import UIKit

/// Materials of SwiftUI and of UIKit over a gray, in light and dark, with white right beside them.
@main struct MaterialsApp: App {
    var body: some Scene {
        WindowGroup {
            HStack(spacing: 0) {
                VStack(spacing: 0) {
                    Color.clear.background(.ultraThinMaterial)
                    Color.clear.background(.regularMaterial)
                    Blur(style: .systemThickMaterial)
                    Blur(style: .dark)
                    Color.clear.background(.regularMaterial).environment(\.colorScheme, .dark)
                }
                Color.white.overlay { Text("Materials") }
            }
            .background(Color(white: 0.5))
            .ignoresSafeArea()
        }
    }
}

struct Blur: UIViewRepresentable {
    let style: UIBlurEffect.Style
    func makeUIView(context: Context) -> UIVisualEffectView { UIVisualEffectView(effect: UIBlurEffect(style: style)) }
    func updateUIView(_ view: UIVisualEffectView, context: Context) {}
}
