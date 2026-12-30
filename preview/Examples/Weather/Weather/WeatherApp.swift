import SwiftUI

@main
struct WeatherApp: App {
    var body: some Scene { WindowGroup { Forecast() } }
}

struct Day: Identifiable {
    let id: String, symbol: String, low: Double, high: Double
    static let week = [
        Day(id: "Monday", symbol: "sun.max.fill", low: 14, high: 24),
        Day(id: "Tuesday", symbol: "cloud.sun.fill", low: 13, high: 21),
        Day(id: "Wednesday", symbol: "cloud.rain.fill", low: 11, high: 17),
        Day(id: "Thursday", symbol: "cloud.fill", low: 10, high: 18),
        Day(id: "Friday", symbol: "sun.max.fill", low: 12, high: 23),
    ]
}

struct Forecast: View {
    @State private var usesFahrenheit = false
    @State private var expanded: String?
    @Environment(\.colorScheme) private var scheme

    private func degrees(_ celsius: Double) -> String {
        "\(Int((usesFahrenheit ? celsius * 9 / 5 + 32 : celsius).rounded()))°"
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 20) {
                VStack(spacing: 2) {
                    Text("Lisbon").font(.title)
                    Text(degrees(22)).font(.system(size: 88, weight: .thin)).contentTransition(.numericText())
                    Text("Mostly sunny").font(.headline)
                }
                .padding(.top, 20)
                hours
                week
                Grid(horizontalSpacing: 12, verticalSpacing: 12) {
                    GridRow {
                        Tile(title: "Wind", symbol: "wind") { Text("12 km/h").font(.title2) }
                        Tile(title: "Humidity", symbol: "humidity") { Gauge(value: 0.62) { Text("62%") } }
                    }
                    GridRow {
                        Tile(title: "Advice", symbol: "umbrella") {
                            Text("Take an umbrella on Wednesday, and a light jacket for the evenings.").font(.callout)
                        }
                        .gridCellColumns(2)
                    }
                }
                Toggle("Fahrenheit", isOn: $usesFahrenheit.animation()).padding().modifier(Panel())
            }
            .padding()
        }
        .foregroundStyle(.white)
        .background {
            LinearGradient(
                colors: scheme == .dark ? [.black, .indigo] : [.blue, .cyan], startPoint: .top, endPoint: .bottom
            )
            .ignoresSafeArea()
        }
    }

    private var hours: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 22) {
                ForEach(9..<21) { hour in
                    VStack(spacing: 8) {
                        Text("\(hour):00").font(.caption)
                        Image(systemName: hour < 18 ? "sun.max.fill" : "moon.fill").symbolRenderingMode(.multicolor)
                        Text(degrees(24 - abs(14 - Double(hour)))).font(.callout.weight(.medium))
                    }
                }
            }
            .padding()
        }
        .scrollIndicators(.hidden)
        .modifier(Panel())
    }

    private var week: some View {
        VStack(spacing: 0) {
            ForEach(Day.week) { day in
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        Text(day.id).frame(width: 110, alignment: .leading)
                        Image(systemName: day.symbol).frame(width: 30)
                        Text(degrees(day.low)).opacity(0.7).frame(width: 40, alignment: .trailing)
                        RangeBar(low: day.low, high: day.high, bounds: 8...26).frame(height: 5)
                        Text(degrees(day.high)).frame(width: 40, alignment: .trailing)
                    }
                    if expanded == day.id {
                        Text("Between \(degrees(day.low)) and \(degrees(day.high)), with little wind.").font(.footnote)
                            .transition(.opacity)
                    }
                }
                .padding(.vertical, 12).contentShape(.rect)
                .onTapGesture { withAnimation(.snappy) { expanded = expanded == day.id ? nil : day.id } }
                if day.id != "Friday" { Divider().overlay(.white.opacity(0.4)) }
            }
        }
        .padding(.horizontal)
        .modifier(Panel())
    }
}

struct RangeBar: View {
    let low: Double, high: Double, bounds: ClosedRange<Double>
    var body: some View {
        GeometryReader { space in
            let width = space.size.width / (bounds.upperBound - bounds.lowerBound)
            Capsule().fill(.white.opacity(0.25))
            Capsule().fill(LinearGradient(colors: [.mint, .yellow], startPoint: .leading, endPoint: .trailing))
                .frame(width: width * (high - low)).offset(x: width * (low - bounds.lowerBound))
        }
    }
}

struct Panel: ViewModifier {
    func body(content: Content) -> some View {
        content.background(.white.opacity(0.18), in: .rect(cornerRadius: 18))
    }
}

struct Tile<Content: View>: View {
    let title: String, symbol: String
    @ViewBuilder let content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label(title.uppercased(), systemImage: symbol).font(.caption).opacity(0.8)
            content
        }
        .padding().frame(maxWidth: .infinity, minHeight: 100, alignment: .topLeading).modifier(Panel())
    }
}

#Preview { Forecast() }
