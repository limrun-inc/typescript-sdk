import SwiftUI

/// The size each control takes by default.
struct ControlsCases: View {
    @State private var isOn = true
    @State private var value = 0.5
    @State private var text = "abc"
    @State private var number = 1

    var body: some View {
        ScrollView {
            VStack {
                Button("Plain") {}.mark("btn.plain").layoutCase("btn")
                Button("Bordered") {}.buttonStyle(.bordered).mark("btnb.a").layoutCase("btnb")
                Button("Prominent") {}.buttonStyle(.borderedProminent).mark("btnp.a").layoutCase("btnp")
                Button("Large") {}.buttonStyle(.borderedProminent).controlSize(.large).mark("btnl.a").layoutCase("btnl")
                Button("Small") {}.buttonStyle(.bordered).controlSize(.small).mark("btns.a").layoutCase("btns")
                Toggle("Toggle", isOn: $isOn).mark("tog.a").layoutCase("tog")
                Toggle("", isOn: $isOn).labelsHidden().mark("togh.a").layoutCase("togh")
                Slider(value: $value).mark("sl.a").layoutCase("sl")
                Stepper("Step", value: $number).mark("st.a").layoutCase("st")
                TextField("Name", text: $text).mark("tf.a").layoutCase("tf")
                TextField("Name", text: $text).textFieldStyle(.roundedBorder).mark("tfr.a").layoutCase("tfr")
                ProgressView().mark("spin.a").layoutCase("spin")
                ProgressView(value: 0.4).mark("bar.a").layoutCase("bar")
                Divider().mark("div.a").layoutCase("div")
                Label("Label", systemImage: "star").mark("lab.a").layoutCase("lab")
                Picker("P", selection: $number) {
                    Text("A").tag(1)
                    Text("B").tag(2)
                }.pickerStyle(.segmented).mark("seg.a").layoutCase("seg")
                Image(systemName: "star.fill").mark("img.a").layoutCase("img")
                Image(systemName: "chevron.right").mark("chev.a").layoutCase("chev")
                Image(systemName: "heart.fill").font(.title).mark("imgt.a").layoutCase("imgt")
            }
        }
    }
}
