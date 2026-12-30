import SwiftUI

/// Shows one kind of screen at a time and prints where its parts are on the screen. The same source runs on iOS, where
/// Scripts/record-devices.sh names the screen, and in the browser, where each is a preview.
@main struct DevicesApp: App {
    var body: some Scene {
        WindowGroup { Screen(name: UserDefaults.standard.string(forKey: "screen") ?? "plain") }
    }
}

#Preview("plain") { Screen(name: "plain") }
#Preview("nav") { Screen(name: "nav") }
#Preview("pushed") { Screen(name: "pushed") }
#Preview("tabs") { Screen(name: "tabs") }
#Preview("form") { Screen(name: "form") }
#Preview("scroll") { Screen(name: "scroll") }
#Preview("split") { Screen(name: "split") }
#Preview("sheet") { Screen(name: "sheet") }
#Preview("medium") { Screen(name: "medium") }
#Preview("cover") { Screen(name: "cover") }
#Preview("alert") { Screen(name: "alert") }
#Preview("dialog") { Screen(name: "dialog") }
#Preview("popover") { Screen(name: "popover") }
#Preview("tab") { Screen(name: "tab") }
#Preview("folders") { Screen(name: "folders") }
#Preview("columns") { Screen(name: "columns") }
#Preview("quarter") { Screen(name: "quarter") }
#Preview("short") { Screen(name: "short") }
#Preview("inline") { Screen(name: "inline") }
#Preview("bare") { Screen(name: "bare") }
#Preview("deeper") { Screen(name: "deeper") }
#Preview("gradient") { Screen(name: "gradient") }
#Preview("barenav") { Screen(name: "barenav") }

struct Screen: View {
    let name: String
    var body: some View {
        switch name {
        case "nav": NavigationStack { Rows().navigationTitle("Trips").toolbar { Button {} label: { Text("Add").mark("add") } } }
        case "pushed": Pushed()
        case "tabs": Tabs()
        case "form": NavigationStack { Fields().navigationTitle("Settings") }
        case "scroll": Scrolling()
        case "tab": TabView { Tab("Trips", systemImage: "map") { Color.mint.mark("body") } }
        case "split": Split(chosen: 1)
        case "folders": Split(chosen: nil)
        case "columns": Columns()
        case "sheet": Presenting { $0.sheet(isPresented: $1) { Sheet() } }
        case "medium": Presenting { $0.sheet(isPresented: $1) { Sheet().presentationDetents([.medium]) } }
        case "quarter": Presenting { $0.sheet(isPresented: $1) { Sheet().presentationDetents([.fraction(0.25)]) } }
        case "short": Presenting { $0.sheet(isPresented: $1) { Sheet().presentationDetents([.height(200)]) } }
        case "inline":
            TabView {
                Tab("Trips", systemImage: "map") {
                    NavigationStack { Area(name: "body").navigationTitle("Trips").navigationBarTitleDisplayMode(.inline) }
                }
                Tab("Plans", systemImage: "calendar") { Text("Plans") }
            }
        case "bare": Color.mint
        case "deeper": Deeper()
        case "gradient": LinearGradient(colors: [.mint, .blue], startPoint: .top, endPoint: .bottom)
        case "barenav": NavigationStack { Color.mint.navigationTitle("Trips") }
        case "cover": Presenting { $0.fullScreenCover(isPresented: $1) { Sheet() } }
        case "alert":
            Presenting { view, isShown in
                view.alert("Delete trip?", isPresented: isShown) {
                    Button("Delete", role: .destructive) {}
                    Button("Cancel", role: .cancel) {}
                } message: {
                    Text("You cannot undo this.")
                }
            }
        case "dialog":
            Presenting { view, isShown in
                view.confirmationDialog("Sort by", isPresented: isShown) {
                    Button("Name") {}
                    Button("Date") {}
                }
            }
        case "popover":
            Presenting { view, isShown in
                view.popover(isPresented: isShown) { Text("A short note").padding().mark("content") }
            }
        default: Plain()
        }
    }
}

extension View {
    /// Prints this view's frame on the screen.
    func mark(_ name: String) -> some View {
        background(
            GeometryReader { proxy in
                let f = proxy.frame(in: .global)
                Color.clear.task(id: "\(f)") {
                    print(
                        String(
                            format: "FRAME %@ x=%.1f y=%.1f w=%.1f h=%.1f", name, f.minX, f.minY, f.width, f.height))
                }
            })
    }
}

/// A color that fills its part of the screen and prints its frame and size classes.
struct Area: View {
    let name: String
    @Environment(\.horizontalSizeClass) private var across
    @Environment(\.verticalSizeClass) private var down
    var body: some View {
        Color.mint.mark(name)
            .onAppear {
                print("VALUE \(name).across = \(across == .regular ? "regular" : "compact")")
                print("VALUE \(name).down = \(down == .regular ? "regular" : "compact")")
            }
    }
}

struct Plain: View {
    var body: some View {
        GeometryReader { proxy in
            let edges = proxy.safeAreaInsets
            ZStack {
                Color.yellow.ignoresSafeArea()
                Area(name: "safe")
                Text("Safe area").mark("text")
            }
            .onAppear {
                print("VALUE isPad = \(UIDevice.current.userInterfaceIdiom == .pad)")
                print("VALUE edges = \(edges.top) \(edges.leading) \(edges.bottom) \(edges.trailing)")
            }
        }
    }
}

struct Rows: View {
    var body: some View {
        List {
            Section("Next") {
                ForEach(0..<3) { index in
                    NavigationLink { Text("Trip") } label: {
                        Text("Trip \(index)").frame(maxWidth: .infinity, alignment: .leading).mark("row\(index)")
                    }
                }
            }
            Section("Later") {
                ForEach(3..<30) { index in Text("Trip \(index)").mark(index < 5 ? "row\(index)" : "more") }
            }
        }
    }
}

struct Pushed: View {
    @State private var path = [1]
    var body: some View {
        NavigationStack(path: $path) {
            Rows().navigationTitle("Trips")
                .navigationDestination(for: Int.self) { _ in
                    Area(name: "body").navigationTitle("Trip 1").navigationBarTitleDisplayMode(.inline)
                }
        }
    }
}

/// A screen that does not say how large its title is.
struct Deeper: View {
    @State private var path = [1]
    var body: some View {
        NavigationStack(path: $path) {
            List { Text("Trip").mark("row") }.navigationTitle("Trips")
                .navigationDestination(for: Int.self) { _ in Area(name: "body").navigationTitle("Trip 1") }
        }
    }
}

struct Tabs: View {
    var body: some View {
        TabView {
            Tab("Trips", systemImage: "map") { NavigationStack { Rows().navigationTitle("Trips") } }
            Tab("Plans", systemImage: "calendar") { Text("Plans") }
            Tab("Settings", systemImage: "gear") { Text("Settings") }
        }
    }
}

struct Fields: View {
    @State private var isOn = true
    @State private var name = "Oslo"
    var body: some View {
        Form {
            Section("General") {
                Toggle("Reminders", isOn: $isOn).mark("toggle")
                TextField("Name", text: $name).mark("field")
                LabeledContent("Version", value: "1.0").mark("version")
            }
        }
    }
}

struct Scrolling: View {
    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                Text("Wide").frame(maxWidth: .infinity).background(.mint).mark("wide")
                ForEach(0..<20) { index in Text("Line \(index)").mark(index < 2 ? "line\(index)" : "more") }
            }
        }
        .mark("scroller")
    }
}

struct Split: View {
    @State var chosen: Int?
    var body: some View {
        NavigationSplitView {
            List(0..<5, selection: $chosen) { index in Text("Folder \(index)").mark("folder\(index)") }
                .navigationTitle("Folders")
        } detail: {
            Area(name: "detail").navigationTitle("Folder 1")
        }
    }
}

struct Columns: View {
    @State private var folder: Int? = 1
    @State private var note: Int? = 2
    var body: some View {
        NavigationSplitView {
            List(0..<3, selection: $folder) { index in Text("Folder \(index)").mark("folder\(index)") }
                .navigationTitle("Folders")
        } content: {
            List(0..<4, selection: $note) { index in Text("Note \(index)").mark("note\(index)") }
                .navigationTitle("Notes")
        } detail: {
            Area(name: "detail").navigationTitle("Note 2")
        }
    }
}

struct Presenting<Content: View>: View {
    @ViewBuilder let present: (Button<Text>, Binding<Bool>) -> Content
    @State private var isShown = false
    var body: some View {
        present(Button("Show") { isShown = true }, $isShown)
            .mark("behind")
            .task {
                try? await Task.sleep(for: .seconds(0.5))
                isShown = true
            }
    }
}

struct Sheet: View {
    var body: some View {
        NavigationStack {
            Area(name: "content").navigationTitle("New Trip").navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button {} label: { Text("Save").mark("save") } } }
        }
    }
}
