import SwiftUI

/// Cards that a scroll view stops at, and one line for each thing it tells the app.
@main struct Snapping: App { var body: some Scene { WindowGroup { Screen() } } }

struct Screen: View {
    @State private var card: Int?
    @State private var phases: [String] = []
    @State private var geometry = ScrollGeometry()
    @State private var place = ScrollPosition(edge: .top)

    var body: some View {
        VStack(spacing: 20) {
            ScrollView(.horizontal) {
                LazyHStack(spacing: 16) {
                    ForEach(0..<20, id: \.self) { n in
                        Color.orange.frame(width: 280, height: 120).overlay { Text("Card \(n)") }
                    }
                }
                .scrollTargetLayout()
            }
            .frame(height: 120)
            .contentMargins(.horizontal, 20, for: .scrollContent)
            .scrollTargetBehavior(.viewAligned)
            .scrollPosition(id: $card)
            .onScrollPhaseChange { _, new in phases.append("\(new)") }
            .onScrollGeometryChange(for: ScrollGeometry.self) {
                $0
            } action: { _, new in
                geometry = new
            }

            Text("Shows \(card.map(String.init) ?? "nothing")")
            Text(phases.joined(separator: " "))
            Text("Offset \(Int(geometry.contentOffset.x)) of \(Int(geometry.contentSize.width))")
            Text("Container \(Int(geometry.containerSize.width))")
            Button("Clear") { phases = [] }
            Button("Card five") { withAnimation { card = 5 } }

            ScrollView {
                VStack(spacing: 0) { ForEach(0..<40, id: \.self) { Text("Row \($0)").frame(height: 40) } }
            }
            .frame(height: 120)
            .scrollPosition($place)
            Button("Row ten") { withAnimation { place.scrollTo(id: 10, anchor: .top) } }
            Button("Bottom") { withAnimation { place.scrollTo(edge: .bottom) } }
            Text("Moved by hand: \(place.isPositionedByUser ? "yes" : "no")")
        }
    }
}
