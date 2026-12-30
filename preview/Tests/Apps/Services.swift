import AVFoundation
import CloudKit
import CommonCrypto
import CoreImage.CIFilterBuiltins
import CoreMotion
import CoreSpotlight
import EventKit
import FoundationModels
import HealthKit
import StoreKit
import SwiftUI
import TipKit
import Vision
import WatchConnectivity

struct SwipeTip: Tip {
    var title: Text { Text("Swipe to delete") }
    var message: Text? { Text("Drag a row to the left.") }
    var image: Image? { Image(systemName: "hand.draw") }
    var actions: [Action] { Action(id: "more", title: "Learn more") }
}

@Generable struct Recipe { @Guide(description: "A short name") var name: String }

/// What an app does with parts of iOS that a page does not have: it hears no, and shows something else.
@MainActor @Observable final class Services {
    var products = "?"
    var health = "?"
    var calendar = "?"
    var model = "?"
    var text = "?"
    var speech = "?"
    var cloud = "?"
    var workout = "?"
    var indexed = "?"
    var learned = false
    var hash = "?"
    var turns = 0
    private let speaker = AVSpeechSynthesizer()

    func ask() async {
        products = "\((try? await Product.products(for: ["pro"]).count) ?? -1)"
        health = HKHealthStore.isHealthDataAvailable() || CMMotionManager().isDeviceMotionAvailable ? "yes" : "no"
        calendar = (try? await EKEventStore().requestFullAccessToEvents()) == true ? "yes" : "no"
        do {
            model = try await LanguageModelSession().respond(to: "Soup", generating: Recipe.self).content.name
        } catch { model = "no" }
        do {
            _ = try await CKContainer.default().privateCloudDatabase.save(CKRecord(recordType: "Note"))
        } catch let error as CKError { cloud = "\(error.code)" } catch { cloud = "other" }
        do {
            _ = try HKWorkoutSession(healthStore: HKHealthStore(), configuration: HKWorkoutConfiguration())
            workout = "yes"
        } catch { workout = "no" }
        indexed = CSSearchableIndex.isIndexingAvailable() || WCSession.isSupported() ? "yes" : "no"
        let request = VNRecognizeTextRequest { [weak self] request, _ in
            self?.text = "\((request.results as? [VNRecognizedTextObservation])?.count ?? -1)"
        }
        try? VNImageRequestHandler(data: Data()).perform([request])
        speaker.speak(AVSpeechUtterance(string: "Hello"))
        speech = speaker.isSpeaking ? "started" : "silent"
        speaker.stopSpeaking(at: .immediate)
        var digest = [UInt8](repeating: 0, count: Int(CC_SHA256_DIGEST_LENGTH))
        let message = Data("abc".utf8)
        message.withUnsafeBytes { _ = CC_SHA256($0.baseAddress, CC_LONG(message.count), &digest) }
        hash = digest.prefix(4).map { String(format: "%02x", $0) }.joined()
        Timer.scheduledTimer(
            timeInterval: 0.05, target: self, selector: #selector(turn), userInfo: 3, repeats: true)
    }
    @objc private func turn(_ timer: Timer) {
        turns += 1
        if turns == timer.userInfo as? Int { timer.invalidate() }
    }
}

struct Code: View {
    let text: String
    var body: some View {
        if let image { Image(uiImage: image).interpolation(.none).resizable().frame(width: 115, height: 115) }
    }
    private var image: UIImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(text.utf8)
        guard let code = filter.outputImage, let drawn = CIContext().createCGImage(code, from: code.extent) else {
            return nil
        }
        return UIImage(cgImage: drawn)
    }
}

struct ServicesView: View {
    @State private var services = Services()
    private let english = Locale(identifier: "en_US"), german = Locale(identifier: "de_DE")

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            TipView(SwipeTip()) { _ in services.learned = true }
            Code(text: "https://limrun.com").accessibilityLabel("Code")
            Text(written(Measurement(value: 3, unit: UnitLength.kilometers)))
            Text(written(Measurement(value: 0.4, unit: UnitMass.kilograms)))
            Text(Measurement(value: 1, unit: UnitDuration.hours).formatted(.measurement(width: .wide)))
            Text("Products \(services.products), health \(services.health), calendar \(services.calendar)")
            Text("Model \(services.model), text \(services.text), speech \(services.speech)")
            Text("Hash \(services.hash), turns \(services.turns)")
            Text("Cloud \(services.cloud), workout \(services.workout), indexed \(services.indexed)")
            if services.learned { Text("Learned") }
        }
        .padding()
        .task { await services.ask() }
    }
    private func written<U: Dimension>(_ size: Measurement<U>) -> String {
        [
            size.formatted(.measurement(width: .abbreviated).locale(english)),
            size.formatted(.measurement(width: .wide).locale(english)),
            size.formatted(.measurement(width: .abbreviated).locale(german)),
            size.formatted(.measurement(width: .abbreviated, usage: .asProvided).locale(english)),
        ].joined(separator: " | ")
    }
}

#Preview { ServicesView() }
