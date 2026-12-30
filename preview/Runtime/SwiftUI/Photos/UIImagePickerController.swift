@MainActor @preconcurrency public protocol UIImagePickerControllerDelegate: AnyObject {
    func imagePickerController(
        _ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any])
    func imagePickerControllerDidCancel(_ picker: UIImagePickerController)
}
extension UIImagePickerControllerDelegate {
    public func imagePickerController(
        _ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]
    ) {}
    public func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { picker.dismiss(animated: true) }
}

/// Opens the browser's picker, also for the camera, which the preview does not have.
@MainActor @preconcurrency public final class UIImagePickerController: UIViewController {
    public enum SourceType: Int, Sendable { case photoLibrary, camera, savedPhotosAlbum }
    public enum CameraDevice: Int, Sendable { case rear, front }
    public struct InfoKey: RawRepresentable, Hashable, Sendable {
        public let rawValue: String
        public init(rawValue: String) { self.rawValue = rawValue }
        public static let originalImage = Self(rawValue: "original"), editedImage = Self(rawValue: "edited")
        public static let mediaType = Self(rawValue: "type"), imageURL = Self(rawValue: "url")
    }
    public weak var delegate: (any UIImagePickerControllerDelegate & UINavigationControllerDelegate)?
    public var sourceType = SourceType.photoLibrary, allowsEditing = false, mediaTypes = ["public.image"]
    public var cameraDevice = CameraDevice.rear
    public static func isSourceTypeAvailable(_ type: SourceType) -> Bool { type != .camera }
    public static func isCameraDeviceAvailable(_ device: CameraDevice) -> Bool { false }

    public override func viewDidAppear(_ animated: Bool) { open() }
    private func open() {
        Task { @MainActor in
            let photo = await PickedPhoto.pick(.images, limit: 1).first
            guard let photo, let data = try? await photo.data(), let image = UIImage(data: data) else {
                delegate?.imagePickerControllerDidCancel(self)
                return
            }
            var info: [InfoKey: Any] = [.originalImage: image, .mediaType: photo.type.identifier]
            if allowsEditing { info[.editedImage] = image }
            delegate?.imagePickerController(self, didFinishPickingMediaWithInfo: info)
        }
    }
    override var content: AnyView? {
        AnyView(
            Button("Choose a Photo") { [weak self] in self?.open() }
                .frame(maxWidth: .infinity, maxHeight: .infinity))
    }
}
