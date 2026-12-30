import SwiftUI

/// The default gap between neighbours in a stack, by kind of view.
struct SpacingCases: View {
    @State private var isOn = true
    @State private var value = 0.5
    @State private var text = "abc"

    var body: some View {
        ScrollView {
            VStack {
                VStack {
                    Text("T")
                    Color.red.frame(height: 10).mark("tb.b")
                }.layoutCase("tb")
                VStack {
                    Text("T").padding(4)
                    Text("T").mark("pt.b")
                }.layoutCase("pt")
                VStack {
                    Text("T").frame(height: 30)
                    Text("T").mark("ft.b")
                }.layoutCase("ft")
                VStack {
                    HStack {
                        Text("T")
                        Text("U")
                    }
                    Text("T").mark("ht.b")
                }.layoutCase("ht")
                VStack {
                    Button("T") {}
                    Text("T").mark("bt.b")
                }.layoutCase("bt")
                VStack {
                    Button("T") {}.buttonStyle(.bordered)
                    Button("T") {}.buttonStyle(.bordered).mark("bb.b")
                }.layoutCase("bb")
                VStack {
                    Image(systemName: "star")
                    Image(systemName: "star").mark("ss.b")
                }.layoutCase("ss")
                VStack {
                    Text("T")
                    Image(systemName: "star").mark("ts.b")
                }.layoutCase("ts")
                VStack {
                    Text("T").font(.largeTitle)
                    Text("T").mark("lt.b")
                    Text("T").font(.largeTitle).mark("lt.c")
                }.layoutCase("lt")
                HStack {
                    Image(systemName: "star").mark("hs.i")
                    Text("T").mark("hs.b")
                    Image(systemName: "star").mark("hs.c")
                }.layoutCase("hs")
                VStack {
                    TextField("N", text: $text)
                    Text("T").mark("ttf.b")
                }.layoutCase("ttf")
                VStack {
                    Toggle("A", isOn: $isOn)
                    Toggle("B", isOn: $isOn).mark("tt.b")
                    Text("T").mark("tt.c")
                }.layoutCase("tt")
                VStack {
                    Slider(value: $value)
                    Text("T").mark("slt.b")
                }.layoutCase("slt")
                VStack {
                    Text("T")
                    Divider().mark("dv.b")
                    Text("T").mark("dv.c")
                }.layoutCase("dv")
                VStack {
                    VStack { Text("T") }
                    VStack { Text("T") }.mark("vv.b")
                }.layoutCase("vv")
                VStack {
                    Text("T").background(.red)
                    Text("T").mark("bg.b")
                }.layoutCase("bg")
                VStack {
                    Color.red.frame(height: 10)
                    Text("T").font(.largeTitle).mark("bl.b")
                    Text("T").font(.caption).mark("bl.c")
                    Color.red.frame(height: 10).mark("bl.d")
                }.layoutCase("bl")
                VStack {
                    Label("L", systemImage: "star")
                    Label("L", systemImage: "star").mark("ll2.b")
                }.layoutCase("ll2")
            }
        }
    }
}
