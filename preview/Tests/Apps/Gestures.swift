import SwiftUI

@main struct GesturesApp: App {
    var body: some Scene { WindowGroup { GesturesView() } }
}

struct GesturesView: View {
    @GestureState private var step = "idle"
    @GestureState private var pull = CGSize.zero
    @State private var log: [String] = []
    @State private var scale = 1.0
    @State private var angle = 0.0

    private func note(_ text: String) { log.append(text) }

    var body: some View {
        VStack(spacing: 12) {
            Text("Log: " + log.joined(separator: " "))
            Text("Step: " + step)
            Text("Pull: \(Int(pull.width))")
            Button("Clear") { log = [] }
            Text("pull").frame(width: 200, height: 44).background(.red)
                .gesture(
                    DragGesture(minimumDistance: 1).updating($pull) { value, state, _ in state = value.translation })
            Text("sequence").frame(width: 200, height: 44).background(.blue).gesture(sequence)
            Text("either").frame(width: 200, height: 44).background(.green)
                .gesture(
                    TapGesture(count: 2).exclusively(before: TapGesture()).onEnded { value in
                        switch value {
                        case .first: note("double")
                        case .second: note("single")
                        }
                    })
            Text("first").frame(width: 100, height: 30).background(.orange).onTapGesture { note("child") }
                .padding(8).background(.gray).highPriorityGesture(TapGesture().onEnded { note("parent") })
            Text("along").frame(width: 100, height: 30).background(.orange).onTapGesture { note("child") }
                .padding(8).background(.gray).simultaneousGesture(TapGesture().onEnded { note("parent") })
            Text("usual").frame(width: 100, height: 30).background(.orange).onTapGesture { note("child") }
                .padding(8).background(.gray).gesture(TapGesture().onEnded { note("parent") })
            Text("optional").frame(width: 200, height: 30).background(.mint)
                .gesture(log.isEmpty ? TapGesture().onEnded { note("once") } : nil)
            HStack {
                Text("global").frame(width: 90, height: 44).background(.purple)
                    .onTapGesture(coordinateSpace: .global) { note("\(Int($0.x)),\(Int($0.y))") }
                Text("named").frame(width: 90, height: 44).background(.purple)
                    .onTapGesture(coordinateSpace: .named("row")) { note("\(Int($0.x)),\(Int($0.y))") }
            }
            .coordinateSpace(name: "row")
            Text("fingers \(scale.formatted(.number.precision(.fractionLength(2)))) \(Int(angle.rounded()))")
                .frame(width: 300, height: 120).background(.cyan)
                .gesture(
                    MagnifyGesture().onChanged { scale = $0.magnification }
                        .simultaneously(with: RotateGesture().onChanged { angle = $0.rotation.degrees }))
        }
        .font(.system(size: 14))
    }

    private var sequence: some Gesture {
        LongPressGesture(minimumDuration: 0.4).sequenced(before: DragGesture())
            .updating($step) { value, state, _ in
                switch value {
                case .first: state = "pressing"
                case .second(_, nil): state = "held"
                case .second(_, let drag?): state = "moved \(Int(drag.translation.width))"
                }
            }
            .onEnded { value in
                if case .second(true, let drag?) = value { note("dropped:\(Int(drag.translation.width))") }
            }
    }
}
