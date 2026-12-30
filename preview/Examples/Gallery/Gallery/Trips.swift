import Foundation
import Observation
import SwiftUI

struct Trip: Identifiable, Hashable {
    let id = UUID()
    var city: String, country: String, symbol: String, nights: Int, budget: Double, favorite = false
}

@Observable
final class TripStore {
    var trips = [
        Trip(city: "Istanbul", country: "Türkiye", symbol: "sun.max.fill", nights: 4, budget: 820, favorite: true),
        Trip(city: "Kyoto", country: "Japan", symbol: "leaf.fill", nights: 7, budget: 2450.5),
        Trip(city: "Lisbon", country: "Portugal", symbol: "camera.fill", nights: 3, budget: 640),
        Trip(city: "Reykjavik", country: "Iceland", symbol: "snowflake", nights: 5, budget: 1980),
    ]
    var total: Double { trips.reduce(0) { $0 + $1.budget } }
}

extension EnvironmentValues { @Entry var currency = "USD" }

struct TripsView: View {
    @Environment(TripStore.self) private var store
    @Environment(\.currency) private var currency
    @State private var query = ""
    @State private var adding = false

    private var shown: [Trip] {
        query.isEmpty ? store.trips : store.trips.filter { $0.city.localizedCaseInsensitiveContains(query) }
    }

    var body: some View {
        @Bindable var store = store
        NavigationStack {
            List {
                Section {
                    LabeledContent("Planned", value: "\(store.trips.count) trips")
                    LabeledContent("Budget", value: store.total, format: .currency(code: currency))
                }
                Section("Upcoming") {
                    ForEach(shown) { trip in
                        NavigationLink(value: trip) { TripRow(trip: trip) }
                    }
                    .onDelete { store.trips.remove(atOffsets: $0) }
                }
            }
            .navigationTitle("Trips")
            .navigationDestination(for: Trip.self) { trip in
                if let i = store.trips.firstIndex(where: { $0.id == trip.id }) { TripDetail(trip: $store.trips[i]) }
            }
            .searchable(text: $query, prompt: "City")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) { Button("Add", systemImage: "plus") { adding = true } }
            }
            .sheet(isPresented: $adding) { NewTrip().presentationDetents([.medium, .large]) }
        }
    }
}

struct TripRow: View {
    let trip: Trip
    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: trip.symbol)
                .foregroundStyle(.white)
                .frame(width: 36, height: 36)
                .background(Color.brand.gradient, in: .rect(cornerRadius: 9))
            VStack(alignment: .leading, spacing: 2) {
                Text(trip.city).font(.headline)
                Text("^[\(trip.nights) night](inflect: true) in \(trip.country)").font(.subheadline).foregroundStyle(
                    .secondary)
            }
            Spacer()
            if trip.favorite { Image(systemName: "heart.fill").foregroundStyle(.pink) }
        }
    }
}

struct TripDetail: View {
    @Binding var trip: Trip
    @State private var confirming = false
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                ZStack(alignment: .bottomLeading) {
                    LinearGradient(colors: [.brand, .indigo], startPoint: .topLeading, endPoint: .bottomTrailing)
                    Text(trip.country).font(.title2.bold()).foregroundStyle(.white).padding()
                }
                .frame(height: 180)
                .clipShape(.rect(cornerRadius: 24))
                Text(
                    "Spend **\(trip.nights) nights** in \(trip.city). Bring a *light* jacket and comfortable shoes, because the old town is best seen on foot."
                )
                Stepper("Nights: \(trip.nights)", value: $trip.nights, in: 1...30)
                Toggle("Favorite", isOn: $trip.favorite.animation())
                if trip.favorite {
                    Label("Saved to favorites", systemImage: "heart.fill").foregroundStyle(.pink).transition(
                        .scale.combined(with: .opacity))
                }
                Button {
                    confirming = true
                } label: {
                    Text("Book for \(trip.budget, format: .currency(code: "USD"))").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent).controlSize(.large)
            }
            .padding()
        }
        .navigationTitle(trip.city)
        .navigationBarTitleDisplayMode(.inline)
        .alert("Book this trip?", isPresented: $confirming) {
            Button("Cancel", role: .cancel) {}
            Button("Book") { trip.favorite = true }
        } message: {
            Text("You can cancel for free until the day before.")
        }
    }
}

struct NewTrip: View {
    @Environment(TripStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var city = ""
    @State private var nights = 2.0
    @FocusState private var focused: Bool
    var body: some View {
        NavigationStack {
            Form {
                TextField("City", text: $city).focused($focused)
                VStack(alignment: .leading) {
                    Text("Nights: \(Int(nights))")
                    Slider(value: $nights, in: 1...14, step: 1)
                }
            }
            .navigationTitle("New Trip")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        store.trips.append(
                            Trip(
                                city: city, country: "Somewhere", symbol: "mappin", nights: Int(nights),
                                budget: nights * 180))
                        dismiss()
                    }.disabled(city.isEmpty)
                }
            }
            .onAppear { focused = true }
        }
    }
}

#Preview("Trip row") {
    TripRow(trip: Trip(city: "Oslo", country: "Norway", symbol: "snowflake", nights: 1, budget: 400)).padding()
}
#Preview("Detail") {
    @Previewable @State var trip = Trip(city: "Oslo", country: "Norway", symbol: "snowflake", nights: 2, budget: 400)
    NavigationStack { TripDetail(trip: $trip) }
}
