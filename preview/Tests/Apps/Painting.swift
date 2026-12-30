import SwiftUI

/// Everything a canvas can draw besides plain shapes, each in its own square of 100 points.
@main struct Painting: App { var body: some Scene { WindowGroup { Screen() } } }

struct Screen: View {
    var body: some View {
        Canvas { context, size in
            func square(_ column: Int, _ row: Int, _ draw: (inout GraphicsContext) -> Void) {
                var part = context
                part.translateBy(x: CGFloat(column) * 100, y: CGFloat(row) * 100)
                part.stroke(Path(CGRect(x: 0, y: 0, width: 100, height: 100)), with: .color(.gray), lineWidth: 1)
                draw(&part)
            }
            let box = Path(CGRect(x: 20, y: 20, width: 40, height: 40))
            let other = Path(CGRect(x: 40, y: 40, width: 40, height: 40))

            // Text, by a point and in a rectangle.
            square(0, 0) { c in
                c.draw(Text("Mid").font(.system(size: 20)), at: CGPoint(x: 50, y: 50))
                c.draw(Text("Top").foregroundStyle(.red), at: .zero, anchor: .topLeading)
            }
            square(1, 0) { c in
                c.draw(Text("Several words wrap in here"), in: CGRect(x: 10, y: 10, width: 80, height: 50))
            }
            square(2, 0) { c in
                var text = c.resolve(Text("Turned").font(.system(size: 16, weight: .bold)))
                text.shading = .color(.blue)
                let size = text.measure(in: CGSize(width: 100, height: 100))
                c.rotate(by: .degrees(30))
                c.fill(Path(CGRect(origin: CGPoint(x: 20, y: 0), size: size)), with: .color(.yellow))
                c.draw(text, at: CGPoint(x: 20, y: 0), anchor: .topLeading)
            }

            // Images and symbols.
            square(3, 0) { c in
                c.draw(Image(systemName: "star.fill"), at: CGPoint(x: 25, y: 25))
                var star = c.resolve(Image(systemName: "star.fill"))
                star.shading = .color(.orange)
                c.draw(star, in: CGRect(x: 40, y: 40, width: 50, height: 50))
            }
            square(0, 1) { c in
                guard let dot = c.resolveSymbol(id: "dot") else { return }
                c.draw(dot, at: CGPoint(x: 30, y: 30))
                c.opacity = 0.5
                c.draw(dot, at: CGPoint(x: 70, y: 30))
                c.draw(dot, in: CGRect(x: 20, y: 60, width: 60, height: 30))
            }

            // Layers fade and blend as one, their shapes one by one.
            square(1, 1) { c in
                c.opacity = 0.5
                c.drawLayer { layer in
                    layer.fill(box, with: .color(.red))
                    layer.fill(other, with: .color(.blue))
                }
            }
            square(2, 1) { c in
                c.opacity = 0.5
                c.fill(box, with: .color(.red))
                c.fill(other, with: .color(.blue))
            }
            square(3, 1) { c in
                c.fill(box, with: .color(.yellow))
                c.blendMode = .multiply
                c.fill(other, with: .color(.cyan))
            }

            // Clips.
            square(0, 2) { c in
                c.clip(to: Path(ellipseIn: CGRect(x: 20, y: 20, width: 60, height: 60)))
                c.fill(Path(CGRect(x: 0, y: 0, width: 50, height: 100)), with: .color(.green))
                c.clip(to: Path(CGRect(x: 0, y: 0, width: 100, height: 50)))
                c.fill(Path(CGRect(x: 50, y: 0, width: 50, height: 100)), with: .color(.purple))
            }
            square(1, 2) { c in
                c.clip(to: Path(ellipseIn: CGRect(x: 20, y: 20, width: 60, height: 60)), options: .inverse)
                c.fill(Path(CGRect(x: 10, y: 10, width: 80, height: 80)), with: .color(.green))
            }
            square(2, 2) { c in
                c.clipToLayer { mask in
                    mask.draw(Text("AB").font(.system(size: 50, weight: .black)), at: CGPoint(x: 50, y: 50))
                }
                c.fill(
                    Path(CGRect(x: 0, y: 0, width: 100, height: 100)),
                    with: .linearGradient(
                        Gradient(colors: [.red, .blue]), startPoint: CGPoint(x: 10, y: 0),
                        endPoint: CGPoint(x: 90, y: 0)))
            }

            // Filters.
            square(3, 2) { c in
                c.addFilter(.blur(radius: 5))
                c.fill(box, with: .color(.red))
            }
            square(0, 3) { c in
                c.addFilter(.shadow(color: .black, radius: 3, x: 6, y: 6))
                c.fill(box, with: .color(.red))
                c.fill(other, with: .color(.yellow))
            }
            square(1, 3) { c in
                c.addFilter(.alphaThreshold(min: 0.5, color: .indigo))
                c.addFilter(.blur(radius: 8))
                c.drawLayer { layer in
                    layer.fill(Path(ellipseIn: CGRect(x: 10, y: 30, width: 40, height: 40)), with: .color(.black))
                    layer.fill(Path(ellipseIn: CGRect(x: 54, y: 30, width: 40, height: 40)), with: .color(.black))
                }
            }
            square(2, 3) { c in
                c.scaleBy(x: 2, y: 2)
                c.addFilter(.blur(radius: 5))
                c.fill(Path(CGRect(x: 10, y: 10, width: 20, height: 20)), with: .color(.red))
            }
            square(3, 3) { c in
                c.addFilter(.grayscale(1))
                c.addFilter(.colorMultiply(.yellow))
                c.fill(box, with: .color(.white))
                c.fill(other, with: .color(.red))
            }

            square(0, 4) { c in
                c.fill(
                    Path(ellipseIn: CGRect(x: 10, y: 10, width: 80, height: 80)),
                    with: .conicGradient(
                        Gradient(colors: [.red, .green, .red]), center: CGPoint(x: 50, y: 50), angle: .degrees(90)))
            }
            square(1, 4) { c in
                c.withCGContext { cg in
                    cg.setFillColor(gray: 0, alpha: 1)
                    cg.fill(CGRect(x: 10, y: 20, width: 30, height: 60))
                }
            }
            square(2, 4) { c in
                c.fill(box, with: .color(.red))
                c.blendMode = .destinationOut
                c.fill(other, with: .color(.black))
            }
            square(3, 4) { c in
                c.addFilter(.shadow(color: .blue, radius: 0, x: 5, y: 5))
                c.draw(Text("Hi").font(.system(size: 40, weight: .bold)), at: CGPoint(x: 50, y: 50))
            }

            // A symbol that lights up what is under it, through a filter.
            square(1, 4) { c in
                guard let glow = c.resolveSymbol(id: "glow") else { return }
                c.addFilter(.colorMultiply(.red))
                c.draw(glow, at: CGPoint(x: 60, y: 30))
                c.draw(glow, at: CGPoint(x: 70, y: 30))
            }
        } symbols: {
            Rectangle().fill(Color(red: 0.4, green: 0.2, blue: 0.1)).frame(width: 20, height: 20)
                .blendMode(.plusLighter).tag("glow")
            Circle().fill(.teal).frame(width: 30, height: 30).overlay { Text("7").foregroundStyle(.white) }.tag("dot")
        }
        .frame(width: 400, height: 500)
        .background(Color(white: 0.9))
    }
}
