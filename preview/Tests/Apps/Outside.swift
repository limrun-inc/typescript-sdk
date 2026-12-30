import SwiftUI

/// A view that is drawn far outside the row it is in, so it shows while its row does not.
@main struct OutsideApp: App {
    var body: some Scene { WindowGroup { Outside() } }
}

struct Outside: View {
    @State private var taps = 0
    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                ForEach(0..<30) { i in
                    ZStack {
                        Text("Row \(i)")
                        if i == 25 {
                            Text("Taps: \(taps)").frame(width: 160, height: 60)
                                .background(taps.isMultiple(of: 2) ? Color(red: 1, green: 0, blue: 0) : .black)
                                .offset(x: 100, y: -2300).onTapGesture { taps += 1 }
                        }
                    }.frame(maxWidth: .infinity).frame(height: 100)
                }
            }
        }
    }
}
