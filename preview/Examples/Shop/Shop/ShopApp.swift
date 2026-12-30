import Observation
import SwiftUI

@main
struct ShopApp: App {
    @State private var cart = Cart()
    var body: some Scene { WindowGroup { Catalog().environment(cart) } }
}

struct Product: Identifiable, Hashable {
    let id: String
    let price: Double
    let symbol: String
    let hue: Double
    var color: Color { Color(hue: hue, saturation: 0.5, brightness: 0.9) }

    static let all = [
        Product(id: "Lamp", price: 39, symbol: "lightbulb.fill", hue: 0.12),
        Product(id: "Headphones", price: 129.5, symbol: "headphones", hue: 0.6),
        Product(id: "Camera", price: 449, symbol: "camera.fill", hue: 0.95),
        Product(id: "Book", price: 14.99, symbol: "book.fill", hue: 0.35),
        Product(id: "Gift Card", price: 25, symbol: "gift.fill", hue: 0.8),
        Product(id: "Umbrella", price: 22.4, symbol: "umbrella.fill", hue: 0.5),
    ]
}

@Observable final class Cart {
    var counts: [Product: Int] = [:]
    var total: Double { counts.reduce(0) { $0 + $1.key.price * Double($1.value) } }
    var count: Int { counts.values.reduce(0, +) }
    var products: [Product] { counts.keys.sorted { $0.id < $1.id } }
}

struct Catalog: View {
    enum Order: String, CaseIterable { case featured = "Featured", price = "Price", name = "Name" }

    @Environment(Cart.self) private var cart
    @State private var order = Order.featured
    @State private var showsCart = false

    private var products: [Product] {
        switch order {
        case .featured: Product.all
        case .price: Product.all.sorted { $0.price < $1.price }
        case .name: Product.all.sorted { $0.id < $1.id }
        }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 16), GridItem(.flexible())], spacing: 16) {
                    ForEach(products) { product in
                        NavigationLink(value: product) { ProductCard(product: product) }.buttonStyle(.plain)
                    }
                }
                .padding()
            }
            .navigationTitle("Shop")
            .navigationDestination(for: Product.self) { ProductPage(product: $0) }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Menu("Sort", systemImage: "arrow.up.arrow.down") {
                        ForEach(Order.allCases, id: \.self) { order in
                            Button(order.rawValue) { withAnimation { self.order = order } }
                        }
                    }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Cart", systemImage: "cart") { showsCart = true }
                }
            }
            .safeAreaInset(edge: .bottom) {
                if cart.count > 0 {
                    Text("\(cart.count) in cart, \(cart.total, format: .currency(code: "USD"))")
                        .font(.footnote.weight(.semibold)).padding(.horizontal, 16).padding(.vertical, 10)
                        .background(.tint, in: .capsule).foregroundStyle(.white)
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                }
            }
            .sheet(isPresented: $showsCart) { CartPage() }
        }
    }
}

struct ProductCard: View {
    let product: Product
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            RoundedRectangle(cornerRadius: 14).fill(product.color.gradient).aspectRatio(1.2, contentMode: .fit)
                .overlay { Image(systemName: product.symbol).font(.largeTitle).foregroundStyle(.white) }
            Text(product.id).font(.subheadline.weight(.medium))
            Text(product.price, format: .currency(code: "USD")).font(.footnote).foregroundStyle(.secondary)
        }
    }
}

struct ProductPage: View {
    @Environment(Cart.self) private var cart
    @State private var count = 1
    @State private var showsDetails = false
    let product: Product

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Rectangle().fill(product.color.gradient).frame(height: 240)
                    .overlay { Image(systemName: product.symbol).font(.system(size: 80)).foregroundStyle(.white) }
                VStack(alignment: .leading, spacing: 16) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(product.id).font(.title.bold())
                        Spacer()
                        Text(product.price, format: .currency(code: "USD")).font(.title3)
                    }
                    Stepper("Quantity: \(count)", value: $count, in: 1...9)
                    DisclosureGroup("Details", isExpanded: $showsDetails) {
                        Text("Made to last, and easy to repair. Ships within two days.")
                            .font(.callout).foregroundStyle(.secondary).padding(.top, 8)
                    }
                    Button {
                        withAnimation { cart.counts[product, default: 0] += count }
                    } label: {
                        Label("Add to cart", systemImage: "cart.badge.plus").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent).controlSize(.large)
                    if let inCart = cart.counts[product] { Text("\(inCart) in your cart").foregroundStyle(.green) }
                }
                .padding(.horizontal)
            }
        }
        .navigationBarTitleDisplayMode(.inline)
    }
}

struct CartPage: View {
    @Environment(Cart.self) private var cart
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            List {
                ForEach(cart.products) { product in
                    LabeledContent(product.id) {
                        Text("\(cart.counts[product] ?? 0) ×  \(product.price, format: .number)")
                    }
                }
                .onDelete { for index in $0 { cart.counts[cart.products[index]] = nil } }
                Section {
                    LabeledContent("Total") { Text(cart.total, format: .currency(code: "USD")).bold() }
                }
            }
            .overlay { if cart.count == 0 { ContentUnavailableView("Your cart is empty", systemImage: "cart") } }
            .navigationTitle("Cart")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } } }
        }
    }
}

#Preview { Catalog().environment(Cart()) }
