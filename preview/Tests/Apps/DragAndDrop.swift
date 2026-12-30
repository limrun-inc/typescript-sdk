import SwiftUI
import UniformTypeIdentifiers

/// Views to drag and places to drop them. See Specs/Interaction/DragAndDrop.md for what iOS does.
@main struct DragAndDropApp: App {
    var body: some Scene { WindowGroup { Places() } }
}

struct Places: View {
    @State private var got = "nothing"
    @State private var said = "nothing"
    @State private var isOver = false
    @State private var items = ["One", "Two", "Three"]
    @State private var taps = 0
    @State private var order = ["A", "B", "C"]
    @State private var moving: String?

    var body: some View {
        VStack(spacing: 30) {
            HStack(spacing: 20) {
                Text("Apple").padding().background(.orange).contextMenu { Button("Eat") { said = "eaten" } }
                    .draggable("Apple")
                Text("Pear").padding().background(.green).draggable("Pear") {
                    Text("Pear!").padding(30).background(.red)
                }
                Button("Tap \(taps)") { taps += 1 }.draggable("Button")
            }
            Text("Got \(got)").frame(width: 200, height: 120).background(isOver ? Color.yellow : .gray)
                .dropDestination(for: String.self) { new, place in
                    got = new.joined()
                    said = "\(Int(place.x.rounded())) \(Int(place.y.rounded()))"
                    return true
                } isTargeted: {
                    isOver = $0
                }
            Text("Said \(said)").frame(width: 200, height: 80).background(.mint)
                .onDrop(of: [.text], isTargeted: nil) { providers in
                    _ = providers[0].loadObject(ofClass: String.self) { text, _ in said = "loaded \(text ?? "")" }
                    return true
                }
            HStack {
                ForEach(order, id: \.self) { name in
                    Text(name).frame(width: 60, height: 60).background(.teal)
                        .onDrag {
                            moving = name
                            return NSItemProvider(object: name as NSString)
                        }
                        .onDrop(of: [UTType.text], delegate: Sorter(name: name, order: $order, moving: $moving))
                }
            }
            List {
                ForEach(items, id: \.self) { Text($0).draggable($0) }
                    .dropDestination(for: String.self) { new, index in items.insert(contentsOf: new, at: index) }
            }
            .frame(height: 220)
        }
    }
}

struct Sorter: DropDelegate {
    let name: String
    @Binding var order: [String]
    @Binding var moving: String?

    func dropEntered(info: DropInfo) {
        guard let moving, moving != name, let from = order.firstIndex(of: moving),
            let to = order.firstIndex(of: name)
        else { return }
        withAnimation { order.move(fromOffsets: [from], toOffset: to > from ? to + 1 : to) }
    }
    func dropUpdated(info: DropInfo) -> DropProposal? { DropProposal(operation: .move) }
    func performDrop(info: DropInfo) -> Bool {
        moving = nil
        return true
    }
}
