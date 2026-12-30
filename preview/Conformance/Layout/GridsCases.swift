import SwiftUI

/// How grids size columns and rows.
struct GridsCases: View {

    var body: some View {
        ScrollView {
            VStack {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 70))], spacing: 10) {
                    ForEach(0..<5) { i in Color.red.frame(height: 20).mark("grid\(i)") }
                }.layoutCase("grid")
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.fixed(50)), GridItem(.flexible())]) {
                    ForEach(0..<4) { i in Text("\(i)").mark("gridf\(i)") }
                }.layoutCase("gridf")
                Grid {
                    GridRow {
                        Text("Name").mark("g.a")
                        Text("V").mark("g.b")
                    }
                    GridRow {
                        Text("X").mark("g.c")
                        Text("Value").mark("g.d")
                    }
                }.layoutCase("g")
            }
        }
    }
}
