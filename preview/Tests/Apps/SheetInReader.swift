import SwiftUI

/// Presents from inside a GeometryReader, whose content exists only once the reader has its place.
@main
struct SheetInReader: App {
    @State private var isOpen = false
    @State private var isConfirming = false

    var body: some Scene {
        WindowGroup {
            GeometryReader { _ in
                Button("Open") { isOpen = true }
                    .sheet(isPresented: $isOpen) {
                        GeometryReader { _ in
                            Button("Ask") { isConfirming = true }
                                .alert("Are you sure?", isPresented: $isConfirming) { Button("Yes") {} }
                        }
                    }
            }
        }
    }
}
