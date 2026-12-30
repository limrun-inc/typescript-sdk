import Charts
import SwiftUI

@main struct ChartsApp: App {
    var body: some Scene { WindowGroup { ContentView() } }
}

struct Sale: Identifiable {
    let id = UUID(), month: String, side: String
    var count: Double
}
private let sales = [
    Sale(month: "Jan", side: "East", count: 3), Sale(month: "Feb", side: "East", count: 7),
    Sale(month: "Mar", side: "East", count: 5), Sale(month: "Jan", side: "West", count: 6),
    Sale(month: "Feb", side: "West", count: 2), Sale(month: "Mar", side: "West", count: 9),
]
private let fruit = [("Apple", 12.0), ("Pear", 30), ("Plum", 21), ("Fig", 47)]
private func day(_ number: Int) -> Date {
    Calendar.current.date(from: DateComponents(year: 2026, month: 3, day: number))!
}

struct ContentView: View {
    @State private var name: String?
    @State private var most = 47.0

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                Chart(fruit, id: \.0) { name, count in
                    BarMark(x: .value("Fruit", name), y: .value("Count", name == "Fig" ? most : count))
                }
                .chartXSelection(value: $name)
                .chartOverlay { Where(proxy: $0, name: "bars", x: ["Apple", "Pear"], y: [0.0, 20]) }
                .frame(width: 370, height: 150)
                Text("Chosen: \(name ?? "none")")
                Button("Sell more figs") { withAnimation { most = 90 } }

                Chart(sales) {
                    BarMark(x: .value("Month", $0.month), y: .value("Count", $0.count))
                        .foregroundStyle(by: .value("Side", $0.side))
                }
                .chartOverlay { Where(proxy: $0, name: "stack", x: ["Feb"], y: [5.0]) }
                .frame(width: 370, height: 150)

                Chart(1..<8, id: \.self) { number in
                    LineMark(
                        x: .value("Day", day(number), unit: .day),
                        y: .value("Count", [3, 8, 5, 12, 9, 14, 10][number - 1]))
                }
                .chartOverlay { Where(proxy: $0, name: "days", x: [day(4)], y: [5.0]) }
                .frame(width: 181, height: 120)
            }
        }
    }
}

/// Writes where the chart puts values.
private struct Where<X: Plottable>: View {
    let proxy: ChartProxy, name: String, x: [X], y: [Double]
    var body: some View {
        GeometryReader { area in
            let plot = area[proxy.plotFrame!]
            let places = (x.map { proxy.position(forX: $0) } + y.map { proxy.position(forY: $0) })
                .map { String(format: "%.1f", $0 ?? -1) }
            Text("\(name): \(String(format: "%.1f×%.1f", plot.width, plot.height)) \(places.joined(separator: " "))")
                .font(.system(size: 8))
        }
        .allowsHitTesting(false)
    }
}
