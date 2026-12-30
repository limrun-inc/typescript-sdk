/// The balloon of a marker, with its tip at the lower edge and the title below. SwiftUI and UIKit show the same one.
/// See Specs/Platform/Maps.md for its sizes.
struct MarkerBalloon: View {
    static let size = CGSize(width: 94 / 3, height: 34.94)
    let glyph: AnyView, title: AnyView?, tint: AnyShapeStyle?, isSelected: Bool

    var body: some View {
        let tint = tint ?? AnyShapeStyle(Color.red.gradient)
        let width = Self.size.width
        ZStack(alignment: .bottom) {
            if isSelected { Circle().fill(tint).stroke(.white, lineWidth: 2).frame(width: 8, height: 8).offset(y: 4) }
            ZStack(alignment: .top) {
                Balloon().fill(.white).shadow(color: .black.opacity(0.25), radius: 1.5, y: 1)
                Circle().fill(tint).frame(width: 26.8, height: 26.8).frame(width: width, height: width)
                glyph.font(.system(size: 13, weight: .semibold)).foregroundStyle(.white)
                    .frame(width: width, height: width)
            }
            .scaleEffect(isSelected ? 68 / width : 1, anchor: .bottom)
            .offset(y: isSelected ? -7 : 0)
        }
        .frame(width: width, height: Self.size.height)
        .overlay(alignment: .bottom) { MarkerTitle(title: title) }
        .fixedSize()
        .animation(.spring(duration: 0.3), value: isSelected)
    }
}

/// Its middle is 11 points below the lower edge of what it is laid over.
struct MarkerTitle: View {
    let title: AnyView?
    var body: some View {
        title?.font(.system(size: 11, weight: .semibold)).lineLimit(1).fixedSize()
            .shadow(color: Color(.systemBackground), radius: 1)
            .frame(height: 0).offset(y: 11)
    }
}

/// A circle with a small tip at its bottom.
private struct Balloon: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path(ellipseIn: CGRect(x: rect.minX, y: rect.minY, width: rect.width, height: rect.width))
        path.move(to: CGPoint(x: rect.midX + 6, y: rect.minY + rect.width - 2))
        path.addLine(to: CGPoint(x: rect.midX, y: rect.maxY))
        path.addLine(to: CGPoint(x: rect.midX - 6, y: rect.minY + rect.width - 2))
        path.closeSubpath()
        return path
    }
}
