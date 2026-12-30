import AVFoundation
import SwiftUI

/// Layers inside layers, as views from UIKit tutorials have them.
final class PictureView: UIView {
    private let sky = CAGradientLayer(), ring = CAShapeLayer(), sun = CALayer()
    override init(frame: CGRect) {
        super.init(frame: frame)
        sky.colors = [UIColor.red.cgColor, UIColor.blue.cgColor]
        (sky.startPoint, sky.endPoint) = (CGPoint(x: 0, y: 0.5), CGPoint(x: 1, y: 0.5))
        (ring.strokeColor, ring.fillColor, ring.lineWidth) = (UIColor.green.cgColor, nil, 20)
        ring.strokeEnd = 0.5
        sun.backgroundColor = UIColor.yellow.cgColor
        layer.addSublayer(ring)
        layer.addSublayer(sun)
        layer.insertSublayer(sky, at: 0)
    }
    required init?(coder: NSCoder) { fatalError() }
    override func layoutSubviews() {
        super.layoutSubviews()
        sky.frame = bounds
        sun.frame = CGRect(x: 90, y: 90, width: 20, height: 20)
        ring.path =
            UIBezierPath(
                arcCenter: CGPoint(x: 100, y: 100), radius: 60, startAngle: 0, endAngle: 2 * .pi, clockwise: true
            ).cgPath
    }
}
/// Only its mask can be seen.
final class RoundView: UIView {
    override func layoutSubviews() {
        backgroundColor = .orange
        let mask = CAShapeLayer()
        mask.path = UIBezierPath(ovalIn: bounds).cgPath
        layer.mask = mask
    }
}
/// The layer that a view asks for.
final class CameraView: UIView {
    override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
    var preview: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
}
final class CameraController: UIViewController {
    private let session = AVCaptureSession()
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        let preview = AVCaptureVideoPreviewLayer(session: session)
        preview.frame = view.layer.bounds
        preview.videoGravity = .resizeAspectFill
        view.layer.addSublayer(preview)
    }
}
/// Its particles stay in the middle, so that there is something to look for.
final class ConfettiView: UIView {
    override class var layerClass: AnyClass { CAEmitterLayer.self }
    override func layoutSubviews() {
        let cell = CAEmitterCell()
        (cell.birthRate, cell.lifetime) = (10, 1)
        cell.color = UIColor.magenta.cgColor
        cell.contentsScale = UIScreen.main.scale
        cell.contents =
            UIGraphicsImageRenderer(size: CGSize(width: 40, height: 40)).image {
                UIColor.white.setFill()
                $0.fill(CGRect(x: 0, y: 0, width: 40, height: 40))
            }.cgImage
        let emitter = layer as! CAEmitterLayer
        emitter.emitterPosition = CGPoint(x: bounds.midX, y: bounds.midY)
        emitter.emitterCells = [cell]
    }
}

struct Shown<V: UIView>: UIViewRepresentable {
    let make: () -> V
    func makeUIView(context: Context) -> V { make() }
    func updateUIView(_ view: V, context: Context) {}
}
struct Camera: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> CameraController { CameraController() }
    func updateUIViewController(_ controller: CameraController, context: Context) {}
}

struct LayersView: View {
    var body: some View {
        VStack(spacing: 0) {
            Shown { PictureView() }.frame(width: 200, height: 200)
            Shown { RoundView() }.frame(width: 100, height: 100)
            Shown {
                let view = CameraView()
                view.preview.videoGravity = .resizeAspectFill
                view.backgroundColor = .purple
                return view
            }
            .frame(width: 100, height: 100)
            Camera().frame(width: 100, height: 100)
            Shown { ConfettiView() }.frame(width: 100, height: 100)
            Text("Below")
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .ignoresSafeArea()
        .background(.white)
    }
}

#Preview { LayersView() }
