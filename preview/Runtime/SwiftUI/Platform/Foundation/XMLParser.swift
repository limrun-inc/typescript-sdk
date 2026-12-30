// Outside Apple's systems the parser is in a module of its own. It passes on neither text in CDATA nor, from `parse()`,
// that a document has a mistake, so this class does.

import FoundationXML

/// Hears what a document holds. Every method is optional.
public protocol XMLParserDelegate: AnyObject {
    func parserDidStartDocument(_ parser: XMLParser)
    func parserDidEndDocument(_ parser: XMLParser)
    func parser(
        _ parser: XMLParser, didStartElement elementName: String, namespaceURI: String?,
        qualifiedName qName: String?, attributes attributeDict: [String: String])
    func parser(
        _ parser: XMLParser, didEndElement elementName: String, namespaceURI: String?, qualifiedName qName: String?)
    func parser(_ parser: XMLParser, didStartMappingPrefix prefix: String, toURI namespaceURI: String)
    func parser(_ parser: XMLParser, didEndMappingPrefix prefix: String)
    func parser(_ parser: XMLParser, foundCharacters string: String)
    func parser(_ parser: XMLParser, foundIgnorableWhitespace whitespaceString: String)
    func parser(_ parser: XMLParser, foundProcessingInstructionWithTarget target: String, data: String?)
    func parser(_ parser: XMLParser, foundComment comment: String)
    func parser(_ parser: XMLParser, foundCDATA CDATABlock: Data)
    func parser(_ parser: XMLParser, parseErrorOccurred parseError: any Error)
    func parser(_ parser: XMLParser, validationErrorOccurred validationError: any Error)
}
extension XMLParserDelegate {
    public func parserDidStartDocument(_ parser: XMLParser) {}
    public func parserDidEndDocument(_ parser: XMLParser) {}
    public func parser(
        _ parser: XMLParser, didStartElement elementName: String, namespaceURI: String?,
        qualifiedName qName: String?, attributes attributeDict: [String: String]
    ) {}
    public func parser(
        _ parser: XMLParser, didEndElement elementName: String, namespaceURI: String?, qualifiedName qName: String?
    ) {}
    public func parser(_ parser: XMLParser, didStartMappingPrefix prefix: String, toURI namespaceURI: String) {}
    public func parser(_ parser: XMLParser, didEndMappingPrefix prefix: String) {}
    public func parser(_ parser: XMLParser, foundCharacters string: String) {}
    public func parser(_ parser: XMLParser, foundIgnorableWhitespace whitespaceString: String) {}
    public func parser(_ parser: XMLParser, foundProcessingInstructionWithTarget target: String, data: String?) {}
    public func parser(_ parser: XMLParser, foundComment comment: String) {}
    /// Who does not ask for CDATA gets it as text.
    public func parser(_ parser: XMLParser, foundCDATA CDATABlock: Data) {
        self.parser(parser, foundCharacters: String(decoding: CDATABlock, as: UTF8.self))
    }
    public func parser(_ parser: XMLParser, parseErrorOccurred parseError: any Error) {}
    public func parser(_ parser: XMLParser, validationErrorOccurred validationError: any Error) {}
}

open class XMLParser: NSObject {
    public typealias ErrorCode = FoundationXML.XMLParser.ErrorCode
    public static let errorDomain = "NSXMLParserErrorDomain"
    open weak var delegate: (any XMLParserDelegate)?
    open private(set) var parserError: (any Error)?
    private let parser: FoundationXML.XMLParser

    public init(data: Data) { parser = FoundationXML.XMLParser(data: data) }
    public convenience init(stream: InputStream) {
        stream.open()
        var data = Data()
        var part = [UInt8](repeating: 0, count: 65536)
        while case let count = stream.read(&part, maxLength: part.count), count > 0 { data += part[..<count] }
        stream.close()
        self.init(data: data)
    }
    public convenience init?(contentsOf url: URL) {
        guard let data = try? Data(contentsOf: url) else { return nil }
        self.init(data: data)
    }

    open var shouldProcessNamespaces: Bool {
        get { parser.shouldProcessNamespaces }
        set { parser.shouldProcessNamespaces = newValue }
    }
    open var shouldReportNamespacePrefixes: Bool {
        get { parser.shouldReportNamespacePrefixes }
        set { parser.shouldReportNamespacePrefixes = newValue }
    }
    open var shouldResolveExternalEntities = false
    open var lineNumber: Int { parser.lineNumber }
    open var columnNumber: Int { parser.columnNumber }

    /// - Returns: Whether the document has no mistake.
    @discardableResult open func parse() -> Bool {
        let relay = Relay(self)
        parser.delegate = relay
        _ = parser.parse()
        parser.delegate = nil
        return parserError == nil
    }
    open func abortParsing() { fail(NSError(domain: Self.errorDomain, code: 512)) }

    /// Only the first mistake is told, and nothing after it.
    fileprivate func fail(_ error: any Error) {
        guard parserError == nil else { return }
        parserError = error
        delegate?.parser(self, parseErrorOccurred: error)
    }
}

private final class Relay: NSObject, FoundationXML.XMLParserDelegate {
    private unowned let owner: XMLParser
    init(_ owner: XMLParser) { self.owner = owner }
    private var delegate: (any XMLParserDelegate)? { owner.parserError == nil ? owner.delegate : nil }

    func parserDidStartDocument(_ parser: FoundationXML.XMLParser) { delegate?.parserDidStartDocument(owner) }
    func parserDidEndDocument(_ parser: FoundationXML.XMLParser) { delegate?.parserDidEndDocument(owner) }
    func parser(
        _ parser: FoundationXML.XMLParser, didStartElement name: String, namespaceURI: String?,
        qualifiedName: String?, attributes: [String: String]
    ) {
        delegate?.parser(
            owner, didStartElement: name, namespaceURI: namespaceURI, qualifiedName: qualifiedName,
            attributes: attributes)
    }
    func parser(
        _ parser: FoundationXML.XMLParser, didEndElement name: String, namespaceURI: String?, qualifiedName: String?
    ) { delegate?.parser(owner, didEndElement: name, namespaceURI: namespaceURI, qualifiedName: qualifiedName) }
    func parser(_ parser: FoundationXML.XMLParser, didStartMappingPrefix prefix: String, toURI uri: String) {
        delegate?.parser(owner, didStartMappingPrefix: prefix, toURI: uri)
    }
    func parser(_ parser: FoundationXML.XMLParser, didEndMappingPrefix prefix: String) {
        delegate?.parser(owner, didEndMappingPrefix: prefix)
    }
    func parser(_ parser: FoundationXML.XMLParser, foundCharacters text: String) {
        delegate?.parser(owner, foundCharacters: text)
    }
    func parser(_ parser: FoundationXML.XMLParser, foundIgnorableWhitespace text: String) {
        delegate?.parser(owner, foundIgnorableWhitespace: text)
    }
    func parser(
        _ parser: FoundationXML.XMLParser, foundProcessingInstructionWithTarget target: String, data: String?
    ) { delegate?.parser(owner, foundProcessingInstructionWithTarget: target, data: data) }
    func parser(_ parser: FoundationXML.XMLParser, foundComment comment: String) {
        delegate?.parser(owner, foundComment: comment)
    }
    func parser(_ parser: FoundationXML.XMLParser, foundCDATA block: Data) {
        delegate?.parser(owner, foundCDATA: block)
    }
    func parser(_ parser: FoundationXML.XMLParser, parseErrorOccurred error: any Error) { owner.fail(error) }
}
