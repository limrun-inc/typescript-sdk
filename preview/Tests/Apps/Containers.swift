import SwiftUI

extension ContainerValues { @Entry var isWide = false }

/// Containers of an app's own, which take apart whatever they are given.
struct Cards<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View {
        VStack(spacing: 8) {
            Group(subviews: content) { all in
                Text("Cards: \(all.count)")
                if let first = all.first { first.font(.title).padding(4).background(.yellow) }
                ForEach(all.dropFirst()) { card in
                    card.frame(maxWidth: card.containerValues.isWide ? .infinity : 160).padding(4).background(.mint)
                }
            }
        }
    }
}
struct Shelves<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View {
        ForEach(sections: content) { shelf in
            VStack {
                HStack {
                    shelf.header
                    Text("(\(shelf.content.count))")
                }.bold()
                HStack { shelf.content }
                shelf.footer.font(.footnote)
            }
        }
    }
}
/// The way before iOS 18.
struct Divided: _VariadicView.MultiViewRoot {
    func body(children: _VariadicView.Children) -> some View {
        let last = children.last?.id
        ForEach(children) { child in
            child
            if child.id != last { Text("—") }
        }
    }
}

struct ContainersView: View {
    @State private var names = ["Ada", "Ben", "Cleo"]
    @State private var moved = false

    var body: some View {
        VStack(spacing: 16) {
            Cards {
                Button("Add \(names.count)") { names.append("Dan") }
                ForEach(names, id: \.self) { Text($0).containerValue(\.isWide, $0 == "Ben") }
            }
            Shelves {
                Text("Loose")
                Section("Fruit") {
                    Text("Fig")
                    Text("Plum")
                }
                Section {
                    Text("Leek")
                } header: {
                    Text("Greens")
                } footer: {
                    Text("Fresh")
                }
            }
            _VariadicView.Tree(Divided()) {
                Text("One")
                Text("Two")
            }
            // Where each stands comes from guides under other modifiers.
            ZStack(alignment: .topLeading) {
                ForEach(0..<4) { i in
                    Text("Tile \(i)").frame(width: 60, height: 20)
                        .alignmentGuide(.leading) { _ in CGFloat(i % 2) * -70 }
                        .alignmentGuide(.top) { _ in CGFloat(i / 2) * -30 }
                        .opacity(0.9).padding(.zero)
                }
            }
            Text("Letters 📚").foregroundStyle(.red)
            Button("Move") { moved.toggle() }
                .animation(.linear(duration: 0.2)) { $0.offset(x: moved ? 60 : 0) }
                .transaction { $0.disablesAnimations = false }
        }
    }
}

#Preview { ContainersView() }
