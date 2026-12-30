import Charts
import MapKit
import SwiftUI

/// Things that show only while a condition holds, in every kind of builder.
@main struct ConditionsApp: App {
    var body: some Scene {
        WindowGroup { Conditions() }
        if #available(iOS 17, *) { WindowGroup(id: "more") { Text("More") } }
    }
}

struct Conditions: View {
    @State private var isOn = false
    private let place = CLLocationCoordinate2D(latitude: 41, longitude: 29)

    var body: some View {
        NavigationStack {
            VStack {
                Map { if isOn { Marker("Pin", coordinate: place) } }
                    .frame(height: 200)
                Chart {
                    BarMark(x: .value("Name", "Apples"), y: .value("Count", 3))
                    if isOn { BarMark(x: .value("Name", "Pears"), y: .value("Count", 5)) }
                }
                .chartXAxis { AxisMarks { value in if value.index > 0 { AxisValueLabel() } } }
                .chartYAxis { if isOn { AxisMarks(values: [4]) } }
                .frame(height: 200)
                Toggle("Show", isOn: $isOn)
            }
            .toolbar { if isOn { ToolbarItem(placement: .primaryAction) { Button("Done") {} } } }
        }
    }
}
