import SwiftUI
import WebKit

/// What an app with a look of its own needs. See Specs/Text/OwnFonts.md, Specs/Text/Prompts.md, Specs/Layout/SafeAreas.md
/// and Specs/Platform/WebViews.md.
@main struct BrandingApp: App { var body: some Scene { WindowGroup { Branding() } } }

struct Branding: View {
    @State private var widths: [String: Int] = [:]
    @State private var heights: [String: Int] = [:]
    @State private var insets: [String: String] = [:]
    @State private var page = ""
    @State private var text = ""

    /// Four letters in the light font are 24 points wide, in the regular one 40 and in the bold one 72.
    private var fonts: [(String, Text)] {
        [
            ("family", Text("AAAA").font(.custom("Blocks", size: 20))),
            ("file", Text("AAAA").font(.custom("blocks-light", size: 20))),
            ("full", Text("AAAA").font(.custom("Blocks Bold", size: 20))),
            ("thin", Text("AAAA").font(.custom("Blocks", size: 20).weight(.thin))),
            ("medium", Text("AAAA").font(.custom("Blocks", size: 20).weight(.medium))),
            ("semibold", Text("AAAA").font(.custom("Blocks", size: 20).weight(.semibold))),
            ("bold", Text("AAAA").font(.custom("Blocks-Light", size: 20)).bold()),
        ]
    }
    private func field(_ name: String, _ text: Binding<String>, _ prompt: Text) -> some View {
        TextField("", text: text, prompt: prompt)
            .onGeometryChange(for: CGFloat.self, of: \.size.height) { heights[name] = Int($0) }
    }
    private func note(_ name: String) -> some View {
        Color.clear.onGeometryChange(for: EdgeInsets.self, of: \.safeAreaInsets) {
            insets[name] = "\(Int($0.top)) \(Int($0.bottom))"
        }
    }
    private func told(_ values: [String: some CustomStringConvertible]) -> String {
        values.sorted { $0.key < $1.key }.map { "\($0.key) \($0.value)" }.joined(separator: ", ")
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            ForEach(fonts, id: \.0) { name, text in
                text.onGeometryChange(for: CGFloat.self, of: \.size.width) { widths[name] = Int($0.rounded()) }
            }
            Text(told(widths))
            Text(told(insets))
            Text(page)
            TextField("", text: $text, prompt: Text("████").foregroundStyle(.red))
            TextField("", text: $text, prompt: Text("████")).foregroundStyle(.blue)
            field("large", $text, Text("████").font(.largeTitle).foregroundStyle(.green))
            field("typed", .constant("Typed"), Text("████").font(.largeTitle)).lineLimit(1)
            field("small", $text, Text("small").font(.caption))
            TextField("", text: $text, prompt: Text(String(repeating: "long ", count: 40)), axis: .vertical)
                .onGeometryChange(for: CGFloat.self, of: \.size.height) { heights["vertical"] = Int($0) }
            Text(told(heights))
            WebPage { page = $0 }.frame(height: 100)
            Spacer()
        }
        .padding()
        .background { note("plain") }
        .background { note("keyboard").ignoresSafeArea(.keyboard) }
        .background { note("top").ignoresSafeArea(edges: .top) }
        .background { note("all").ignoresSafeArea() }
    }
}

struct WebPage: UIViewRepresentable {
    let tell: (String) -> Void
    final class Listener: NSObject, WKScriptMessageHandler {
        var tell: ((String) -> Void)?
        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            tell?("\(message.body)")
        }
    }
    func makeCoordinator() -> Listener { Listener() }
    func makeUIView(context: Context) -> WKWebView {
        context.coordinator.tell = tell
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(context.coordinator, name: "tell")
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.loadHTMLString(
            """
            <!doctype html><meta name="viewport" content="width=device-width">
            <style>
            #row { width: 34px } #late { width: 10px }
            @media (pointer: coarse) { #row { width: 44px } }
            @media (hover: hover) { #row { width: 99px } }
            @media (hover) { #late { height: 99px } }
            </style>
            <div id="row">row</div><div id="late">late</div><div style="height: 3000px"></div>
            <script>
            addEventListener('load', () => {
              const style = document.createElement('style')
              style.textContent = '@media (any-pointer: coarse) and (hover: none) { #late { width: 20px } }'
              document.head.append(style)
              const older = document.querySelector('style')
              older.sheet.insertRule('@media (hover: hover) { #late { width: 98px } }', older.sheet.cssRules.length)
              const box = document.createElement('div')
              box.innerHTML = '<style>@media ( HOVER : hover ) { #late { width: 97px } }</style>'
              document.body.append(box)
              setTimeout(() => {
                const width = (id) => document.getElementById(id).offsetWidth
                const hovers = document.getElementById('late').offsetHeight === 99
                const bar = innerWidth - document.documentElement.clientWidth
                const fine = matchMedia('(pointer: fine)').matches
                webkit.messageHandlers.tell.postMessage(`row ${width('row')}, late ${width('late')}, bar ${bar}, fine ${fine}, hovers ${hovers}`)
              }, 100)
            })
            </script>
            """, baseURL: nil)
        return view
    }
    func updateUIView(_ view: WKWebView, context: Context) {}
}
