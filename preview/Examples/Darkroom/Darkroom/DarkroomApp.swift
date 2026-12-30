import PhotosUI
import SwiftUI

@main
struct DarkroomApp: App {
    var body: some Scene { WindowGroup { DarkroomView() } }
}

struct DarkroomView: View {
    @State private var look = Look.original
    @State private var photo = Photo.sunset
    @State private var choice: PhotosPickerItem?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    Image(uiImage: look.applied(to: photo))
                        .resizable()
                        .scaledToFit()
                        .clipShape(.rect(cornerRadius: 16))
                        .accessibilityLabel("Photo, \(look.name)")
                    Picker("Look", selection: $look) {
                        ForEach(Look.allCases, id: \.self) { Text($0.name) }
                    }
                    .pickerStyle(.segmented)
                    CaptionView(title: "Evening at the lake", text: Photo.story)
                        .frame(height: 116)
                    ContactSheet(file: PhotoFile(photo))
                        .frame(height: 100)
                }
                .padding()
            }
            .navigationTitle("Darkroom")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                PhotosPicker(selection: $choice, matching: .images) {
                    Label("Choose a photo", systemImage: "photo.on.rectangle")
                }
            }
            .onChange(of: choice) {
                Task {
                    guard let data = try? await choice?.loadTransferable(type: Data.self),
                        let image = UIImage(data: data)
                    else { return }
                    photo = image
                }
            }
        }
    }
}

#Preview { DarkroomView() }
