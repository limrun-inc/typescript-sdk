@MainActor @preconcurrency public protocol UIDocumentPickerDelegate: AnyObject {
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL])
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController)
}
extension UIDocumentPickerDelegate {
    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {}
    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {}
}

/// Opens the browser's file picker, or saves files where the browser puts downloads.
@MainActor @preconcurrency open class UIDocumentPickerViewController: UIViewController {
    open weak var delegate: (any UIDocumentPickerDelegate)?
    open var allowsMultipleSelection = false, shouldShowFileExtensions = false, directoryURL: URL?
    private var types: [UTType] = [], saved: [URL]?

    public init(forOpeningContentTypes types: [UTType], asCopy: Bool = false) {
        self.types = types
        super.init(nibName: nil, bundle: nil)
    }
    public init(forExporting files: [URL], asCopy: Bool = false) {
        saved = files
        super.init(nibName: nil, bundle: nil)
    }
    public required init?(coder: NSCoder) { nil }

    override var isShownByBrowser: Bool { saved != nil }
    open override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        start()
    }
    private func start() {
        Task { @MainActor in
            var files: [URL] = []
            if let saved {
                for file in saved { if (try? await PickedFile.save(file)) != nil { files.append(file) } }
            } else {
                files = (try? await PickedFile.copies(of: types, limit: allowsMultipleSelection ? 0 : 1)) ?? []
            }
            close?()
            if files.isEmpty {
                delegate?.documentPickerWasCancelled(self)
            } else {
                delegate?.documentPicker(self, didPickDocumentsAt: files)
            }
        }
    }
    /// Browsers may refuse to open a picker by itself, but not after a tap on this.
    override var content: AnyView? {
        AnyView(
            Button("Choose Files") { [weak self] in self?.start() }
                .frame(maxWidth: .infinity, maxHeight: .infinity))
    }
}
