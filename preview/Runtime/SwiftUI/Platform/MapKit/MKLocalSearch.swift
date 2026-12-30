import Foundation

public struct MKError: Error, Hashable, Sendable {
    public enum Code: UInt, Sendable {
        case unknown = 1, serverFailure, loadingThrottled, placemarkNotFound, directionsNotFound, decodingFailure
    }
    public let code: Code
    public init(_ code: Code) { self.code = code }
}

/// Finds nothing, as on a phone without a network: names of places need a service.
public final class MKLocalSearch: NSObject, @unchecked Sendable {
    public struct ResultType: OptionSet, Sendable {
        public let rawValue: UInt
        public init(rawValue: UInt) { self.rawValue = rawValue }
        public static let address = Self(rawValue: 1), pointOfInterest = Self(rawValue: 2),
            physicalFeature = Self(rawValue: 4)
    }
    public final class Request: NSObject, @unchecked Sendable {
        public var naturalLanguageQuery: String?, region = MKCoordinateRegion(), resultTypes: ResultType = [],
            pointOfInterestFilter: MKPointOfInterestFilter?, addressFilter: MKAddressFilter?
        public override init() {}
        public init(naturalLanguageQuery: String) { self.naturalLanguageQuery = naturalLanguageQuery }
        public init(naturalLanguageQuery: String, region: MKCoordinateRegion) {
            (self.naturalLanguageQuery, self.region) = (naturalLanguageQuery, region)
        }
        public init(completion: MKLocalSearchCompletion) { naturalLanguageQuery = completion.title }
    }
    public final class Response: NSObject, @unchecked Sendable {
        public let mapItems: [MKMapItem] = [], boundingRegion = MKCoordinateRegion()
    }
    public typealias CompletionHandler = (Response?, (any Error)?) -> Void

    private let query: String
    public let isSearching = false
    public init(request: Request) { query = request.naturalLanguageQuery ?? "" }
    public func start() async throws -> Response {
        warn()
        throw MKError(.serverFailure)
    }
    public func start(completionHandler: @escaping CompletionHandler) {
        warn()
        _later(0) { completionHandler(nil, MKError(.serverFailure)) }
    }
    public func cancel() {}
    private func warn() {
        Host.warn("MKLocalSearch finds no places in a preview, as without a network. It was asked for \"\(query)\"")
    }
}

public final class MKLocalSearchCompletion: NSObject, @unchecked Sendable {
    public let title: String, subtitle: String, titleHighlightRanges: [NSValue] = [],
        subtitleHighlightRanges: [NSValue] = []
    init(_ title: String, _ subtitle: String) { (self.title, self.subtitle) = (title, subtitle) }
}
@MainActor @preconcurrency public protocol MKLocalSearchCompleterDelegate: NSObjectProtocol {
    func completerDidUpdateResults(_ completer: MKLocalSearchCompleter)
    func completer(_ completer: MKLocalSearchCompleter, didFailWithError error: any Error)
}
extension MKLocalSearchCompleterDelegate {
    public func completerDidUpdateResults(_ completer: MKLocalSearchCompleter) {}
    public func completer(_ completer: MKLocalSearchCompleter, didFailWithError error: any Error) {}
}
public final class MKLocalSearchCompleter: NSObject, @unchecked Sendable {
    public struct ResultType: OptionSet, Sendable {
        public let rawValue: UInt
        public init(rawValue: UInt) { self.rawValue = rawValue }
        public static let address = Self(rawValue: 1), pointOfInterest = Self(rawValue: 2), query = Self(rawValue: 4),
            physicalFeature = Self(rawValue: 8)
    }
    public weak var delegate: (any MKLocalSearchCompleterDelegate)?
    public var region = MKCoordinateRegion(), resultTypes: ResultType = [],
        pointOfInterestFilter: MKPointOfInterestFilter?, addressFilter: MKAddressFilter?
    public let results: [MKLocalSearchCompletion] = [], isSearching = false
    public var queryFragment = "" {
        didSet {
            guard !queryFragment.isEmpty else { return }
            _later(0) { [weak self] in
                MainActor.assumeIsolated {
                    if let self { self.delegate?.completer(self, didFailWithError: MKError(.serverFailure)) }
                }
            }
        }
    }
    public func cancel() {}
}
