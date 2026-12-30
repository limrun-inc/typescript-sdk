// Translations for code outside views. They follow the app's language, never `.environment(\.locale, …)`.

extension String {
    /// A text to translate, written as a string with values in it.
    public struct LocalizationValue: ExpressibleByStringInterpolation, Equatable, @unchecked Sendable {
        public typealias StringInterpolation = LocalizedStringKey.StringInterpolation
        let message: Message
        public init(_ s: String) { message = Message(s) }
        public init(stringLiteral s: String) { message = Message(s) }
        public init(stringInterpolation i: StringInterpolation) { message = Message(parts: i.parts) }
        public static func == (a: Self, b: Self) -> Bool {
            a.message.key == b.message.key
                && a.message.segs(.current).words(.current) == b.message.segs(.current).words(.current)
        }
    }

    public init(
        localized value: LocalizationValue, table: String? = nil, bundle: Bundle? = nil, locale: Locale = .current,
        comment: StaticString? = nil
    ) {
        self = value.message.translated(table: table, bundle: bundle, locale, followsLocale: false).words(locale)
    }
    public init(
        localized key: StaticString, defaultValue: LocalizationValue, table: String? = nil, bundle: Bundle? = nil,
        locale: Locale = .current, comment: StaticString? = nil
    ) {
        self = defaultValue.message.translated(
            key: "\(key)", table: table, bundle: bundle, locale, followsLocale: false
        ).words(locale)
    }
    @_disfavoredOverload public init(localized resource: LocalizedStringResource) {
        self = resource.phrase.segs(resource.locale, followsLocale: resource.hasLocale).words(resource.locale)
    }

    /// Fills in values with the formats of the person's region, and the plural forms of `NSLocalizedString`.
    public static func localizedStringWithFormat(_ format: String, _ values: CVarArg...) -> String {
        String(_localizedFormat: format, arguments: values)
    }
    /// The build turns `String(format: NSLocalizedString(…), …)` into this, so that plurals work.
    public init(_localizedFormat format: String, _ values: CVarArg...) {
        self.init(_localizedFormat: format, arguments: values)
    }
    public init(_localizedFormat format: String, arguments: [CVarArg]) {
        guard let found = LocalizedText.behind[format] else {
            self = String(format: format, locale: .current, arguments: arguments)
            return
        }
        let values = arguments.map { value in
            if let whole = value as? any BinaryInteger {
                return Message.Value("%lld", number: Double(whole)) {
                    IntegerFormatStyle<Int64>(locale: $0).format(Int64(whole))
                }
            }
            if let number = value as? any BinaryFloatingPoint {
                return Message.Value("%lf", number: Double(number)) { String(format: "%f", locale: $0, Double(number)) }
            }
            return Message.Value("%@") { _ in "\(value)" }
        }
        self = found.text.filled(values, language: found.language, .current).words(.current)
    }
}

extension AttributedString {
    public init(
        localized value: String.LocalizationValue, table: String? = nil, bundle: Bundle? = nil,
        locale: Locale = .current, comment: StaticString? = nil
    ) {
        let text = String(localized: value, table: table, bundle: bundle, locale: locale)
        self = AttributedString(text)
    }
}

/// A text to translate later, where the language is known.
public struct LocalizedStringResource: ExpressibleByStringInterpolation, Equatable, @unchecked Sendable {
    public enum BundleDescription: @unchecked Sendable {
        case main, forClass(AnyClass), atURL(URL)
        var bundle: Bundle? {
            switch self {
            case .main: .main
            case .forClass(let type): Bundle(for: type)
            case .atURL(let url): Bundle(url: url)
            }
        }
    }
    public let key: String
    public let defaultValue: String.LocalizationValue
    public let table: String?
    public var locale: Locale { didSet { hasLocale = true } }
    let bundle: Bundle?
    private(set) var hasLocale = false

    public init(stringLiteral s: String) { self.init(String.LocalizationValue(s)) }
    public init(stringInterpolation i: LocalizedStringKey.StringInterpolation) {
        self.init(String.LocalizationValue(stringInterpolation: i))
    }
    public init(
        _ value: String.LocalizationValue, table: String? = nil, locale: Locale = .current,
        bundle: BundleDescription = .main, comment: StaticString? = nil
    ) { self.init(value.message.key, value, table, locale, bundle.bundle) }
    public init(
        _ key: StaticString, defaultValue: String.LocalizationValue, table: String? = nil, locale: Locale = .current,
        bundle: BundleDescription = .main, comment: StaticString? = nil
    ) { self.init("\(key)", defaultValue, table, locale, bundle.bundle) }
    @_disfavoredOverload public init(
        _ value: String.LocalizationValue, table: String? = nil, locale: Locale = .current, bundle: Bundle,
        comment: StaticString? = nil
    ) { self.init(value.message.key, value, table, locale, bundle) }

    private init(
        _ key: String, _ value: String.LocalizationValue, _ table: String?, _ locale: Locale, _ bundle: Bundle?
    ) {
        self.key = key
        defaultValue = value
        self.table = table
        self.locale = locale
        self.bundle = bundle
    }
    public static func == (a: Self, b: Self) -> Bool {
        a.key == b.key && a.defaultValue == b.defaultValue && a.table == b.table && a.bundle == b.bundle
            && a.locale == b.locale
    }
    var phrase: Text.Phrase { .init(message: defaultValue.message, key: key, table: table, bundle: bundle) }
}

public protocol CustomLocalizedStringResourceConvertible {
    var localizedStringResource: LocalizedStringResource { get }
}

/// The build turns `NSLocalizedString` into this. Foundation has one for its own kind of bundle, which cannot be hidden.
public func _NSLocalizedString(
    _ key: String, tableName: String? = nil, bundle: Bundle = .main, value: String = "", comment: String
) -> String { bundle.localizedString(forKey: key, value: value, table: tableName) }
