/// Something to buy. The preview has no store, so an app finds none, as it does before its products are approved.
public struct Product: Identifiable, Hashable, Sendable {
    public struct ProductType: Hashable, Sendable {
        private let name: String
        public static let consumable = Self(name: "consumable"), nonConsumable = Self(name: "nonConsumable")
        public static let autoRenewable = Self(name: "autoRenewable"), nonRenewable = Self(name: "nonRenewable")
    }
    public struct SubscriptionPeriod: Hashable, Sendable {
        public enum Unit: Hashable, Sendable { case day, week, month, year }
        public let unit: Unit, value: Int
    }
    public struct SubscriptionInfo: Hashable, Sendable {
        public let subscriptionGroupID: String, subscriptionPeriod: SubscriptionPeriod
    }
    public struct PurchaseOption: Hashable, Sendable {
        public static func appAccountToken(_ token: UUID) -> Self { Self() }
        public static func quantity(_ quantity: Int) -> Self { Self() }
    }
    public enum PurchaseResult: Sendable { case success(VerificationResult<Transaction>), userCancelled, pending }
    public let id: String, type: ProductType, displayName: String, description: String
    public let price: Decimal, displayPrice: String, subscription: SubscriptionInfo?

    public static func products<IDs: Collection>(for ids: IDs) async throws -> [Product] where IDs.Element == String {
        Host.warn("The preview has no store, so Product.products(for:) finds nothing")
        return []
    }
    public func purchase(options: Set<PurchaseOption> = []) async throws -> PurchaseResult { .userCancelled }
}
public enum VerificationResult<Signed: Sendable>: Sendable {
    public enum VerificationError: Error { case invalidSignature }
    case unverified(Signed, VerificationError), verified(Signed)
    public var payloadValue: Signed {
        get throws {
            switch self {
            case .unverified(_, let error): throw error
            case .verified(let value): value
            }
        }
    }
    public var unsafePayloadValue: Signed {
        switch self {
        case .unverified(let value, _), .verified(let value): value
        }
    }
}
public enum StoreKitError: Error { case unknown, userCancelled, notAvailableInStorefront, notEntitled }
public struct Storefront: Identifiable, Hashable, Sendable {
    public let id: String, countryCode: String
    /// The preview has no store.
    public static var current: Storefront? { get async { nil } }
}
extension Bundle {
    public var appStoreReceiptURL: URL? { nil }
}
public enum AppStore {
    public static func sync() async throws {}
    public static var canMakePayments: Bool { false }
}

/// StoreKit's transactions have the name of SwiftUI's, and all frameworks are one module here. So one type is both.
extension Transaction {
    public struct Transactions: AsyncSequence, Sendable {
        public struct AsyncIterator: AsyncIteratorProtocol {
            public mutating func next() async -> VerificationResult<Transaction>? { nil }
        }
        public func makeAsyncIterator() -> AsyncIterator { AsyncIterator() }
    }
    public static var currentEntitlements: Transactions { Transactions() }
    public static var all: Transactions { Transactions() }
    public static var updates: Transactions { Transactions() }
    public static var unfinished: Transactions { Transactions() }
    public static func latest(for id: String) async -> VerificationResult<Transaction>? { nil }
    public static func currentEntitlement(for id: String) async -> VerificationResult<Transaction>? { nil }
    public func finish() async {}
    public var id: UInt64 { 0 }
    public var originalID: UInt64 { 0 }
    public var productID: String { "" }
    public var productType: Product.ProductType { .nonConsumable }
    public var purchaseDate: Date { .distantPast }
    public var expirationDate: Date? { nil }
    public var revocationDate: Date? { nil }
    public var isUpgraded: Bool { false }
    public var price: Decimal? { nil }
    public var currency: Locale.Currency? { nil }
    public var currencyCode: String? { nil }
    public var subscriptionGroupID: String? { nil }
    public var purchasedQuantity: Int { 1 }
    public struct OfferType: RawRepresentable, Hashable, Sendable {
        public let rawValue: Int
        public init(rawValue: Int) { self.rawValue = rawValue }
        public static let introductory = Self(rawValue: 1), promotional = Self(rawValue: 2), code = Self(rawValue: 3),
            winBack = Self(rawValue: 4)
    }
    public struct Offer: Hashable, Sendable {
        public struct PaymentMode: RawRepresentable, Hashable, Sendable {
            public let rawValue: String
            public init(rawValue: String) { self.rawValue = rawValue }
            public static let freeTrial = Self(rawValue: "FREE_TRIAL"), payAsYouGo = Self(rawValue: "PAY_AS_YOU_GO"),
                payUpFront = Self(rawValue: "PAY_UP_FRONT")
        }
        public let id: String?, type: OfferType, paymentMode: PaymentMode?
    }
    public var offer: Offer? { nil }
    public var offerType: OfferType? { nil }
    public var offerID: String? { nil }
    public var offerPaymentModeStringRepresentation: String? { nil }
    public var storefront: Storefront { Storefront(id: "143441", countryCode: "USA") }
    public var storefrontCountryCode: String { storefront.countryCode }
}

extension Transaction: @unchecked Sendable {}
