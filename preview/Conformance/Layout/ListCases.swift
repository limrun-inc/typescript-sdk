import SwiftUI

/// How an inset grouped list places rows, headers and footers.
struct ListCases: View {
    var body: some View {
        NavigationStack {
            List {
                Section {
                    Text("Row").mark("list.a")
                    Label("Icon row", systemImage: "star").mark("list.b")
                }
                Section {
                    VStack(alignment: .leading) {
                        Text("Title").font(.headline)
                        Text("Sub").font(.subheadline)
                    }.mark("list.c")
                    Toggle("T", isOn: .constant(true)).mark("list.d")
                } header: {
                    Text("Header").mark("list.h")
                } footer: {
                    Text("Footer").mark("list.f")
                }
                Section { NavigationLink("Link") { Text("x") }.mark("list.e") }
            }.navigationTitle("Title").coordinateSpace(name: "case")
        }
    }
}
