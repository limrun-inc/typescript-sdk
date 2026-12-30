import SwiftUI

/// Bars that a canvas moves by matrices, each from the top left corner of its own square.
struct Projections: View {
    private let right = ProjectionTransform(CGAffineTransform(translationX: 10, y: 0))
    private let larger = ProjectionTransform(CGAffineTransform(scaleX: 2, y: 3))
    private let window = Path(CGRect(x: 0, y: 0, width: 15, height: 15))

    var body: some View {
        Canvas { canvas, _ in
            func bar(_ row: CGFloat, _ change: (inout GraphicsContext) -> Void) {
                var c = canvas
                c.translateBy(x: 20, y: row * 100)
                change(&c)
                c.fill(Path(CGRect(x: 0, y: 0, width: 20, height: 10)), with: .color(.black))
            }
            bar(0) {
                $0.addFilter(.projectionTransform(right))
                $0.clip(to: window)
            }
            bar(1) {
                $0.clip(to: window)
                $0.addFilter(.projectionTransform(right))
            }
            bar(2) {
                $0.addFilter(.projectionTransform(larger))
                $0.addFilter(.projectionTransform(right))
            }
            bar(3) {
                $0.scaleBy(x: 2, y: 2)
                $0.addFilter(.projectionTransform(right))
            }
        }
        .frame(width: 200, height: 400)
        .overlay(alignment: .topTrailing) { Text("Bars") }
    }
}

#Preview { Projections() }
