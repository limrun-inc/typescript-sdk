import SwiftUI

/// The file's thumbnail and details, laid out by UIKit.
struct ContactSheet: UIViewRepresentable {
    let file: PhotoFile

    func makeUIView(context: Context) -> ContactSheetView { ContactSheetView() }
    func updateUIView(_ view: ContactSheetView, context: Context) {
        view.picture.image = file.thumbnail
        view.details.text = file.details
    }
}

final class ContactSheetView: UIView {
    let picture = UIImageView(), heading = UILabel(), details = UILabel()

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .secondarySystemBackground
        layer.cornerRadius = 16
        picture.contentMode = .scaleAspectFill
        picture.clipsToBounds = true
        picture.layer.cornerRadius = 8
        heading.text = "File"
        heading.font = .boldSystemFont(ofSize: 17)
        details.font = .systemFont(ofSize: 15)
        details.textColor = .secondaryLabel
        details.numberOfLines = 0
        for view in [picture, heading, details] {
            view.translatesAutoresizingMaskIntoConstraints = false
            addSubview(view)
        }
        NSLayoutConstraint.activate([
            picture.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 12),
            picture.topAnchor.constraint(equalTo: topAnchor, constant: 12),
            picture.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -12),
            picture.widthAnchor.constraint(equalTo: picture.heightAnchor),
            heading.leadingAnchor.constraint(equalTo: picture.trailingAnchor, constant: 12),
            heading.topAnchor.constraint(equalTo: picture.topAnchor, constant: 4),
            details.leadingAnchor.constraint(equalTo: heading.leadingAnchor),
            details.trailingAnchor.constraint(lessThanOrEqualTo: trailingAnchor, constant: -12),
            details.topAnchor.constraint(equalTo: heading.bottomAnchor, constant: 4),
        ])
    }
    required init?(coder: NSCoder) { fatalError("This view is only made in code") }
}
