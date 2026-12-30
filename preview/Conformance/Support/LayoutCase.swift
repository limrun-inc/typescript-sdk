import SwiftUI

extension View {
    /// Prints this view's frame within its case. The name is `case.part`.
    func mark(_ name: String) -> some View { modifier(FrameReport(name: name)) }

    /// Offers the view a fixed size, so its layout does not depend on its neighbours.
    func layoutCase(_ name: String, _ width: CGFloat = 300, _ height: CGFloat = 200) -> some View {
        mark(name + ".all")
            .frame(width: width, height: height, alignment: .topLeading)
            .coordinateSpace(name: "case")
    }
}

private struct FrameReport: ViewModifier {
    let name: String

    func body(content: Content) -> some View {
        content.background(
            GeometryReader { proxy in
                Color.clear.onAppear {
                    let f = proxy.frame(in: .named("case"))
                    print(
                        String(
                            format: "FRAME %@ x=%.1f y=%.1f w=%.1f h=%.1f", name, f.minX, f.minY, f.width, f.height))
                }
            })
    }
}
