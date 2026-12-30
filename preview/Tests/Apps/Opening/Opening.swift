import SwiftUI
import UIKit
import UniformTypeIdentifiers

private struct Note: FileDocument {
    static let readableContentTypes = [UTType.plainText]
    var text = "Written here"
    init() {}
    init(configuration: ReadConfiguration) throws {
        text = String(decoding: configuration.file.regularFileContents ?? Data(), as: UTF8.self)
    }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: Data(text.utf8))
    }
}

/// Lets someone pick a file with UIKit, as many apps still do.
private struct Picker: UIViewControllerRepresentable {
    let picked: ([URL]) -> Void
    final class Coordinator: NSObject, UIDocumentPickerDelegate {
        let picked: ([URL]) -> Void
        init(_ picked: @escaping ([URL]) -> Void) { self.picked = picked }
        func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
            picked(urls)
        }
    }
    func makeCoordinator() -> Coordinator { Coordinator(picked) }
    func makeUIViewController(context: Context) -> UIDocumentPickerViewController {
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.json])
        picker.delegate = context.coordinator
        return picker
    }
    func updateUIViewController(_ picker: UIDocumentPickerViewController, context: Context) {}
}

@main struct Opening: App {
    var body: some Scene { WindowGroup { Files() } }
}

private struct Files: View {
    @State private var opens = false
    @State private var saves = false
    @State private var picks = false
    @State private var said = "Nothing yet"
    var body: some View {
        VStack(spacing: 20) {
            Image("Badge").resizable().frame(width: 200, height: 100)
            // So large that its pixels fit into no texture.
            Image("Badge").resizable().frame(width: 20, height: 10).scaleEffect(300).frame(width: 40, height: 20)
                .clipped()
            Text(said)
            Button("Open") { opens = true }
            Button("Save") { saves = true }
            Button("Pick") { picks = true }
        }
        .fileImporter(isPresented: $opens, allowedContentTypes: [.plainText], allowsMultipleSelection: true) { result in
            let texts = (try? result.get())?.map { file in
                file.lastPathComponent + ": " + ((try? String(contentsOf: file, encoding: .utf8)) ?? "?")
            }
            said = texts?.joined(separator: ", ") ?? "Failed"
        }
        .fileExporter(isPresented: $saves, document: Note(), contentType: .plainText, defaultFilename: "Notes 1/2") {
            result in
            said = "Saved " + ((try? result.get().lastPathComponent) ?? "nothing")
        }
        .sheet(isPresented: $picks) { Picker { said = "Picked " + $0.map(\.lastPathComponent).joined() } }
    }
}
