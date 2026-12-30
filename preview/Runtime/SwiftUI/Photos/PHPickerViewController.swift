public struct PHPickerConfiguration: Equatable {
    public enum AssetRepresentationMode: Int, Sendable { case automatic, current, compatible }
    public enum Selection: Int, Sendable { case `default`, ordered, continuous, continuousAndOrdered }
    public var filter: PHPickerFilter?, selectionLimit = 1,
        preferredAssetRepresentationMode = AssetRepresentationMode.automatic,
        selection = Selection.default, preselectedAssetIdentifiers: [String] = []
    public init() {}
    public init(photoLibrary: PHPhotoLibrary) {}
    public static func == (a: Self, b: Self) -> Bool { a.filter == b.filter && a.selectionLimit == b.selectionLimit }
}

public struct PHPickerResult: Hashable {
    public let itemProvider: NSItemProvider
    public var assetIdentifier: String? { nil }
    init(_ photo: PickedPhoto) {
        itemProvider = NSItemProvider(photo.type.identifier, name: photo.name) { try await photo.data() }
    }
}

@MainActor @preconcurrency public protocol PHPickerViewControllerDelegate: AnyObject {
    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult])
}

/// Opens the browser's picker as soon as it appears. Browsers may refuse that, so it also has a button that does.
public final class PHPickerViewController: UIViewController {
    public let configuration: PHPickerConfiguration
    public weak var delegate: (any PHPickerViewControllerDelegate)?
    public init(configuration: PHPickerConfiguration) {
        self.configuration = configuration
        super.init(nibName: nil, bundle: nil)
    }
    public required init?(coder: NSCoder) { nil }

    override public func viewDidAppear(_ animated: Bool) { open() }
    private func open() {
        Task { @MainActor in
            let photos = await PickedPhoto.pick(configuration.filter, limit: configuration.selectionLimit)
            // Closing the browser's picker is what "Cancel" is on iOS.
            delegate?.picker(self, didFinishPicking: photos.map(PHPickerResult.init))
        }
    }
    override var content: AnyView? {
        AnyView(
            VStack {
                Button("Choose Photos") { [weak self] in self?.open() }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity))
    }
}
