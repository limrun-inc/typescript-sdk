/// The views that sell things. The preview has no store, so they show what iOS shows without one.
public struct StoreView: View {
    public init<IDs: Collection>(ids: IDs, prefersPromotionalIcon: Bool = false) where IDs.Element == String {}
    public init<Products: Collection>(products: Products, prefersPromotionalIcon: Bool = false)
    where Products.Element == Product {}
    public var body: some View { ClosedStore(what: "Store") }
}
public struct ProductView: View {
    public init(id: String, prefersPromotionalIcon: Bool = false) {}
    public init(_ product: Product, prefersPromotionalIcon: Bool = false) {}
    public var body: some View { ClosedStore(what: "Product") }
}
public struct SubscriptionStoreView: View {
    public init<IDs: Collection>(productIDs: IDs) where IDs.Element == String {}
    public init(groupID: String) {}
    public var body: some View { ClosedStore(what: "Subscription") }
}
private struct ClosedStore: View {
    let what: String
    var body: some View {
        ContentUnavailableView(
            "\(what) Unavailable", systemImage: "bag", description: Text("The preview has no store."))
    }
}

public struct ProductViewStyleName: Sendable {
    public static let automatic = Self(), compact = Self(), regular = Self(), large = Self()
}
public struct StoreButtonKind: Sendable {
    public static let cancellation = Self(), restorePurchases = Self(), redeemCode = Self(), signIn = Self()
    public static let policies = Self()
}
extension View {
    /// Nothing can be bought here, so this is never called.
    public func onInAppPurchaseCompletion(
        perform action: ((Product, Result<Product.PurchaseResult, any Error>) async -> Void)?
    ) -> some View { self }
    public func onInAppPurchaseStart(perform action: ((Product) async -> Void)?) -> some View { self }
    // These style the products, of which there are none.
    public func productDescription(_ visibility: Visibility) -> some View { self }
    public func productViewStyle(_ style: ProductViewStyleName) -> some View { self }
    public func storeButton(_ visibility: Visibility, for kinds: StoreButtonKind...) -> some View { self }
}
