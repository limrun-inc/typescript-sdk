public struct PhotosPickerSelectionBehavior: Hashable, Sendable {
    private let n: Int
    public static let `default` = Self(n: 0), ordered = Self(n: 1), continuous = Self(n: 2),
        continuousAndOrdered = Self(n: 3)
}

/// A photo that was picked. Its data is read when the app asks for it.
public struct PhotosPickerItem: Hashable, Sendable {
    public struct EncodingDisambiguationPolicy: Hashable, Sendable {
        private let n: Int
        public static let automatic = Self(n: 0), current = Self(n: 1), compatible = Self(n: 2)
    }
    private let number: Int, name: String
    public let supportedContentTypes: [UTType]
    /// Only there for apps that give the picker a photo library, which the page does not have.
    public var itemIdentifier: String? { nil }

    init(_ photo: PickedPhoto) {
        number = photo.number
        name = photo.name
        supportedContentTypes = [photo.type]
    }
    /// Nil if the photo has no type that `T` can be made from.
    public func loadTransferable<T: Transferable>(type: T.Type) async throws -> T? {
        let photo = PickedPhoto(number: number, type: supportedContentTypes[0], name: name)
        let transfer = _Transfer(type: photo.type, name: name, data: try await photo.data())
        return try await T.transferRepresentation._readAny(transfer) as? T
    }
    @discardableResult public func loadTransferable<T: Transferable>(
        type: T.Type, completionHandler f: @escaping @Sendable (Result<T?, any Error>) -> Void
    ) -> Progress {
        Task { @MainActor in
            do { f(.success(try await loadTransferable(type: type))) } catch { f(.failure(error)) }
        }
        return Progress(totalUnitCount: 1)
    }
}

/// What to pick, and where it goes.
struct PhotoSelection {
    var filter: PHPickerFilter?, limit: Int
    /// Called only if something was picked.
    var picked: ([PhotosPickerItem]) -> Void

    init(_ item: Binding<PhotosPickerItem?>, _ filter: PHPickerFilter?) {
        self.filter = filter
        limit = 1
        picked = { item.wrappedValue = $0.first }
    }
    init(_ items: Binding<[PhotosPickerItem]>, _ limit: Int?, _ filter: PHPickerFilter?) {
        self.filter = filter
        self.limit = limit ?? 0
        picked = { items.wrappedValue = $0 }
    }
    @MainActor func start(then finished: @escaping () -> Void = {}) {
        // The browser wants the picker to open while the click is still being handled, and a task starts right after.
        Task { @MainActor in
            let photos = await PickedPhoto.pick(filter, limit: limit)
            if !photos.isEmpty { picked(photos.map(PhotosPickerItem.init)) }
            finished()
        }
    }
}

/// A button that lets people pick photos. The browser's file picker takes the place of the one from iOS.
public struct PhotosPicker<Label: View>: View {
    let selection: PhotoSelection, label: Label
    public var body: some View {
        Button {
            selection.start()
        } label: {
            label
        }
    }
    public init(
        selection: Binding<PhotosPickerItem?>, matching filter: PHPickerFilter? = nil,
        preferredItemEncoding: PhotosPickerItem.EncodingDisambiguationPolicy = .automatic,
        @ViewBuilder label: () -> Label
    ) {
        self.selection = PhotoSelection(selection, filter)
        self.label = label()
    }
    public init(
        selection: Binding<PhotosPickerItem?>, matching filter: PHPickerFilter? = nil,
        preferredItemEncoding: PhotosPickerItem.EncodingDisambiguationPolicy = .automatic,
        photoLibrary: PHPhotoLibrary, @ViewBuilder label: () -> Label
    ) { self.init(selection: selection, matching: filter, label: label) }
    public init(
        selection: Binding<[PhotosPickerItem]>, maxSelectionCount: Int? = nil,
        selectionBehavior: PhotosPickerSelectionBehavior = .default, matching filter: PHPickerFilter? = nil,
        preferredItemEncoding: PhotosPickerItem.EncodingDisambiguationPolicy = .automatic,
        @ViewBuilder label: () -> Label
    ) {
        self.selection = PhotoSelection(selection, maxSelectionCount, filter)
        self.label = label()
    }
    public init(
        selection: Binding<[PhotosPickerItem]>, maxSelectionCount: Int? = nil,
        selectionBehavior: PhotosPickerSelectionBehavior = .default, matching filter: PHPickerFilter? = nil,
        preferredItemEncoding: PhotosPickerItem.EncodingDisambiguationPolicy = .automatic,
        photoLibrary: PHPhotoLibrary, @ViewBuilder label: () -> Label
    ) { self.init(selection: selection, maxSelectionCount: maxSelectionCount, matching: filter, label: label) }
}

extension PhotosPicker where Label == Text {
    public init(
        _ title: LocalizedStringKey, selection: Binding<PhotosPickerItem?>, matching filter: PHPickerFilter? = nil,
        preferredItemEncoding: PhotosPickerItem.EncodingDisambiguationPolicy = .automatic
    ) { self.init(selection: selection, matching: filter) { Text(title) } }
    @_disfavoredOverload public init<S: StringProtocol>(
        _ title: S, selection: Binding<PhotosPickerItem?>, matching filter: PHPickerFilter? = nil,
        preferredItemEncoding: PhotosPickerItem.EncodingDisambiguationPolicy = .automatic
    ) { self.init(selection: selection, matching: filter) { Text(title) } }
    public init(
        _ title: LocalizedStringKey, selection: Binding<PhotosPickerItem?>, matching filter: PHPickerFilter? = nil,
        preferredItemEncoding: PhotosPickerItem.EncodingDisambiguationPolicy = .automatic, photoLibrary: PHPhotoLibrary
    ) { self.init(selection: selection, matching: filter) { Text(title) } }
    public init(
        _ title: LocalizedStringKey, selection: Binding<[PhotosPickerItem]>, maxSelectionCount: Int? = nil,
        selectionBehavior: PhotosPickerSelectionBehavior = .default, matching filter: PHPickerFilter? = nil,
        preferredItemEncoding: PhotosPickerItem.EncodingDisambiguationPolicy = .automatic
    ) { self.init(selection: selection, maxSelectionCount: maxSelectionCount, matching: filter) { Text(title) } }
    @_disfavoredOverload public init<S: StringProtocol>(
        _ title: S, selection: Binding<[PhotosPickerItem]>, maxSelectionCount: Int? = nil,
        selectionBehavior: PhotosPickerSelectionBehavior = .default, matching filter: PHPickerFilter? = nil,
        preferredItemEncoding: PhotosPickerItem.EncodingDisambiguationPolicy = .automatic
    ) { self.init(selection: selection, maxSelectionCount: maxSelectionCount, matching: filter) { Text(title) } }
    public init(
        _ title: LocalizedStringKey, selection: Binding<[PhotosPickerItem]>, maxSelectionCount: Int? = nil,
        selectionBehavior: PhotosPickerSelectionBehavior = .default, matching filter: PHPickerFilter? = nil,
        preferredItemEncoding: PhotosPickerItem.EncodingDisambiguationPolicy = .automatic, photoLibrary: PHPhotoLibrary
    ) { self.init(selection: selection, maxSelectionCount: maxSelectionCount, matching: filter) { Text(title) } }
}

extension View {
    private func picker(_ isPresented: Binding<Bool>, _ selection: PhotoSelection) -> some View {
        onChange(of: isPresented.wrappedValue) { _, isOn in
            if isOn { selection.start { isPresented.wrappedValue = false } }
        }
    }
    public func photosPicker(
        isPresented: Binding<Bool>, selection: Binding<PhotosPickerItem?>, matching filter: PHPickerFilter? = nil,
        preferredItemEncoding: PhotosPickerItem.EncodingDisambiguationPolicy = .automatic
    ) -> some View { picker(isPresented, PhotoSelection(selection, filter)) }
    public func photosPicker(
        isPresented: Binding<Bool>, selection: Binding<PhotosPickerItem?>, matching filter: PHPickerFilter? = nil,
        preferredItemEncoding: PhotosPickerItem.EncodingDisambiguationPolicy = .automatic, photoLibrary: PHPhotoLibrary
    ) -> some View { picker(isPresented, PhotoSelection(selection, filter)) }
    public func photosPicker(
        isPresented: Binding<Bool>, selection: Binding<[PhotosPickerItem]>, maxSelectionCount: Int? = nil,
        selectionBehavior: PhotosPickerSelectionBehavior = .default, matching filter: PHPickerFilter? = nil,
        preferredItemEncoding: PhotosPickerItem.EncodingDisambiguationPolicy = .automatic
    ) -> some View { picker(isPresented, PhotoSelection(selection, maxSelectionCount, filter)) }
    public func photosPicker(
        isPresented: Binding<Bool>, selection: Binding<[PhotosPickerItem]>, maxSelectionCount: Int? = nil,
        selectionBehavior: PhotosPickerSelectionBehavior = .default, matching filter: PHPickerFilter? = nil,
        preferredItemEncoding: PhotosPickerItem.EncodingDisambiguationPolicy = .automatic, photoLibrary: PHPhotoLibrary
    ) -> some View { picker(isPresented, PhotoSelection(selection, maxSelectionCount, filter)) }
}
