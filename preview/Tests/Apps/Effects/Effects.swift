import SwiftUI

/// Looks that only the colour of a place tells apart. Every part is a 60 point square, one below the other.
@main struct EffectsApp: App {
    var body: some Scene {
        WindowGroup {
            ScrollView {
                VStack(spacing: 0) {
                    ForEach(Part.allCases, id: \.self) { $0.view.frame(width: 60, height: 60) }
                    Text("Effects").padding(100)
                    Color.clear.frame(height: 2000)
                }
            }
            .contentMargins(0).ignoresSafeArea().background(.white)
        }
    }
}

enum Part: CaseIterable {
    case color, distortion, layer, visual, circles, layers
    @ViewBuilder var view: some View {
        switch self {
        case .color: Color.red.colorEffect(ShaderLibrary.swapped(.float(1)))
        case .distortion:
            HStack(spacing: 0) {
                Color(red: 1, green: 0, blue: 0)
                Color(red: 0, green: 1, blue: 0)
            }
            .distortionEffect(ShaderLibrary.moved(.float2(30, 0)), maxSampleOffset: CGSize(width: 30, height: 0))
        case .layer:
            Color(red: 0, green: 1, blue: 0).layerEffect(ShaderLibrary.dimmed(), maxSampleOffset: .zero)
        case .visual:
            Color(red: 1, green: 0, blue: 0).frame(width: 20, height: 20)
                .visualEffect { effect, place in effect.scaleEffect(60 / place.size.width) }
        case .circles:
            // The straight parts between the corners have no length.
            Path {
                $0.addRoundedRect(
                    in: CGRect(x: 5, y: 5, width: 50, height: 50), cornerSize: CGSize(width: 25, height: 25))
            }
            .stroke(Color(red: 0, green: 0, blue: 1), lineWidth: 10)
        case .layers:
            // The stack takes the size of what has the higher priority, and the other one gets no more than that.
            ZStack {
                Color(red: 0, green: 1, blue: 0)
                Color(red: 0, green: 0, blue: 1).frame(width: 20, height: 20).layoutPriority(1)
            }
        }
    }
}
