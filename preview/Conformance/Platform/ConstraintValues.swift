import UIKit

@MainActor func recordConstraints() {
    let box = UIView(frame: CGRect(x: 0, y: 0, width: 300, height: 100))
    let picture = UIView()
    let title = UILabel()
    let details = UILabel()
    let badge = UIView()
    title.text = "Title"
    details.text = "Two lines of details that do not fit beside the picture"
    details.numberOfLines = 0
    for view in [picture, title, details, badge] {
        view.translatesAutoresizingMaskIntoConstraints = false
        box.addSubview(view)
    }
    NSLayoutConstraint.activate([
        picture.leadingAnchor.constraint(equalTo: box.leadingAnchor, constant: 10),
        picture.topAnchor.constraint(equalTo: box.topAnchor, constant: 10),
        picture.bottomAnchor.constraint(equalTo: box.bottomAnchor, constant: -10),
        picture.widthAnchor.constraint(equalTo: picture.heightAnchor, multiplier: 1.5),
        title.leadingAnchor.constraint(equalTo: picture.trailingAnchor, constant: 8),
        title.topAnchor.constraint(equalTo: picture.topAnchor),
        details.leadingAnchor.constraint(equalTo: title.leadingAnchor),
        details.topAnchor.constraint(equalTo: title.bottomAnchor, constant: 4),
        details.trailingAnchor.constraint(lessThanOrEqualTo: box.trailingAnchor, constant: -10),
        badge.centerXAnchor.constraint(equalTo: box.centerXAnchor),
        badge.centerYAnchor.constraint(equalTo: box.centerYAnchor, constant: 5),
        badge.widthAnchor.constraint(equalToConstant: 20),
        badge.heightAnchor.constraint(equalToConstant: 12),
    ])
    box.layoutIfNeeded()
    for (name, view) in [("picture", picture), ("title", title), ("details", details), ("badge", badge)] {
        let f = view.frame
        record("constraints.\(name)", [f.minX, f.minY, f.width, f.height])
    }
}
