import SwiftUI

/// Views that show somewhere else than where their rows or sides are.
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
        }.overlay(alignment: .bottom) {
            // The back of a card that is turned over, in a card that is.
            Color(red: 0, green: 0, blue: 1).rotation3DEffect(.degrees(180), axis: (x: 0, y: 1, z: 0))
                .frame(width: 300, height: 200).rotation3DEffect(.degrees(150), axis: (x: 0, y: 1, z: 0))
                .padding(.bottom, 100)
        }
    }
}
