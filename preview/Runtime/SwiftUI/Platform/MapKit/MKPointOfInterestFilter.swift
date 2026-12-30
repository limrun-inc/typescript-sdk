public struct MKPointOfInterestCategory: RawRepresentable, Hashable, Sendable {
    public let rawValue: String
    public init(rawValue: String) { self.rawValue = rawValue }
    public static let airport = Self(rawValue: "airport"), atm = Self(rawValue: "atm"),
        bakery = Self(rawValue: "bakery"), bank = Self(rawValue: "bank"), beach = Self(rawValue: "beach"),
        cafe = Self(rawValue: "cafe"), evCharger = Self(rawValue: "evCharger"),
        fitnessCenter = Self(rawValue: "fitnessCenter"), foodMarket = Self(rawValue: "foodMarket"),
        gasStation = Self(rawValue: "gasStation"), hospital = Self(rawValue: "hospital"),
        hotel = Self(rawValue: "hotel"), library = Self(rawValue: "library"), museum = Self(rawValue: "museum"),
        nationalPark = Self(rawValue: "nationalPark"), nightlife = Self(rawValue: "nightlife"),
        park = Self(rawValue: "park"), parking = Self(rawValue: "parking"), pharmacy = Self(rawValue: "pharmacy"),
        publicTransport = Self(rawValue: "publicTransport"), restaurant = Self(rawValue: "restaurant"),
        school = Self(rawValue: "school"), store = Self(rawValue: "store"), theater = Self(rawValue: "theater"),
        university = Self(rawValue: "university")
}
/// Which places a map or a search should name. The preview knows none.
public final class MKPointOfInterestFilter: NSObject, Sendable {
    public static let includingAll = MKPointOfInterestFilter(excluding: []),
        excludingAll = MKPointOfInterestFilter(including: [])
    private let categories: Set<MKPointOfInterestCategory>, includes: Bool
    public init(including all: [MKPointOfInterestCategory]) { (categories, includes) = (Set(all), true) }
    public init(excluding all: [MKPointOfInterestCategory]) { (categories, includes) = (Set(all), false) }
    public func includes(_ one: MKPointOfInterestCategory) -> Bool { categories.contains(one) == includes }
    public func excludes(_ one: MKPointOfInterestCategory) -> Bool { !includes(one) }
}
