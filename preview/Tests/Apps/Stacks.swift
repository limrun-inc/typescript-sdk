import SwiftUI
import UIKit

/// Rows and columns in the ways that UIKit tutorials set them up, and where each view ends up.
@MainActor func box(_ w: CGFloat?, _ h: CGFloat?) -> UIView {
    let v = UIView()
    if let w { v.widthAnchor.constraint(equalToConstant: w).isActive = true }
    if let h { v.heightAnchor.constraint(equalToConstant: h).isActive = true }
    return v
}
final class Sized: UIView {
    var own = CGSize.zero
    override var intrinsicContentSize: CGSize { own }
}
@MainActor func sized(_ w: CGFloat, _ h: CGFloat, hugs: Float = 250, resists: Float = 750) -> UIView {
    let v = Sized()
    v.own = CGSize(width: w, height: h)
    for axis in [NSLayoutConstraint.Axis.horizontal, .vertical] {
        v.setContentHuggingPriority(UILayoutPriority(hugs), for: axis)
        v.setContentCompressionResistancePriority(UILayoutPriority(resists), for: axis)
    }
    return v
}
@MainActor func stackLines() -> [String] {
    var lines: [String] = []
    func check(_ name: String, _ size: CGSize?, _ views: [UIView], _ set: (UIStackView) -> Void) {
        let s = UIStackView(arrangedSubviews: views)
        s.translatesAutoresizingMaskIntoConstraints = false
        set(s)
        let outer = UIView(frame: CGRect(x: 0, y: 0, width: 500, height: 500))
        outer.addSubview(s)
        NSLayoutConstraint.activate([
            s.leadingAnchor.constraint(equalTo: outer.leadingAnchor), s.topAnchor.constraint(equalTo: outer.topAnchor),
        ])
        if let size {
            NSLayoutConstraint.activate([
                s.widthAnchor.constraint(equalToConstant: size.width),
                s.heightAnchor.constraint(equalToConstant: size.height),
            ])
        }
        outer.layoutIfNeeded()
        func f(_ r: CGRect) -> String {
            [r.minX, r.minY, r.width, r.height].map { "\(Int($0.rounded()))" }.joined(separator: ",")
        }
        lines.append(
            name + ": " + f(s.frame) + " | " + views.filter { !$0.isHidden }.map { f($0.frame) }.joined(separator: " "))
    }
    let big = CGSize(width: 300, height: 100)
    check("hug", nil, [sized(40, 20), sized(60, 30)]) { $0.spacing = 10 }
    check("column", nil, [sized(40, 20), sized(60, 30)]) {
        $0.axis = .vertical
        $0.spacing = 10
        $0.alignment = .center
    }
    check("fill", big, [sized(40, 20, hugs: 251), sized(60, 30, hugs: 249)]) { $0.spacing = 10 }
    check("squeeze", CGSize(width: 80, height: 50), [sized(40, 20, resists: 749), sized(60, 30)]) {
        $0.spacing = 10
        $0.alignment = .top
    }
    check("equally", big, [sized(40, 20), sized(60, 30), sized(10, 10)]) {
        $0.distribution = .fillEqually
        $0.spacing = 15
        $0.alignment = .bottom
    }
    check("proportionally", big, [sized(40, 20), sized(60, 30)]) { $0.distribution = .fillProportionally }
    check("spacing", big, [sized(40, 20), sized(60, 30), sized(20, 30)]) {
        $0.distribution = .equalSpacing
        $0.alignment = .center
    }
    check("centering", big, [sized(40, 20), sized(60, 30), sized(20, 30)]) {
        $0.distribution = .equalCentering
        $0.alignment = .center
    }
    check("fixed", nil, [box(50, 40), box(30, 60)]) {
        $0.spacing = 5
        $0.alignment = .center
    }
    check("margins", nil, [sized(40, 20), sized(60, 30)]) {
        $0.isLayoutMarginsRelativeArrangement = true
        $0.layoutMargins = UIEdgeInsets(top: 1, left: 2, bottom: 3, right: 4)
    }
    let first = sized(40, 20)
    let hidden = sized(99, 99)
    hidden.isHidden = true
    check("custom", nil, [first, hidden, sized(60, 30)]) {
        $0.spacing = 10
        $0.setCustomSpacing(30, after: first)
    }
    let inner = UIStackView(arrangedSubviews: [sized(30, 20), sized(30, 20)])
    (inner.axis, inner.spacing) = (.vertical, 4)
    check("nested", nil, [inner, sized(10, 10)]) {
        $0.spacing = 8
        $0.alignment = .center
    }
    return lines
}

struct StacksView: View {
    @State private var lines: [String] = []
    var body: some View {
        VStack(alignment: .leading) { ForEach(lines, id: \.self) { Text($0).font(.system(size: 9)) } }
            .onAppear { lines = stackLines() }
    }
}

#Preview { StacksView() }
