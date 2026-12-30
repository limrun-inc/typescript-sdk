import Foundation
import SwiftUI

/// Prints what Foundation answers. On macOS the same code, without the views, gave the lines the test expects.
func defaultsRules() -> [String] {
    var lines: [String] = []
    func say(_ values: Any...) { lines.append(values.map { "\($0)" }.joined(separator: " ")) }
    let defaults = UserDefaults.standard
    let suite = UserDefaults(suiteName: "rules")!
    var heard = 0
    let listener = NotificationCenter.default.addObserver(
        forName: UserDefaults.didChangeNotification, object: nil, queue: nil
    ) { _ in heard += 1 }
    defer { NotificationCenter.default.removeObserver(listener) }
    defaults.register(defaults: ["first": 9])
    defaults.set(3, forKey: "whole")
    defaults.set(2.5, forKey: "half")
    defaults.set(true, forKey: "yes")
    defaults.set("12", forKey: "text")
    defaults.set(["a", "b"], forKey: "list")
    defaults.set(["k": 1], forKey: "table")
    defaults.set(Data([1, 2]), forKey: "data")
    defaults.set(URL(string: "https://a.b/c"), forKey: "url")
    defaults.set(Date(timeIntervalSince1970: 5), forKey: "date")
    let names = ["whole", "half", "yes", "text", "list", "none"]
    say("integer", names.map(defaults.integer(forKey:)))
    say("double", names.map(defaults.double(forKey:)))
    say("bool", names.map(defaults.bool(forKey:)))
    say("string", names.map { defaults.string(forKey: $0) ?? "nil" })
    say("list", defaults.stringArray(forKey: "list") ?? [], defaults.dictionary(forKey: "table") ?? [:])
    say("data", defaults.data(forKey: "data")?.count ?? 0, defaults.url(forKey: "url")?.absoluteString ?? "nil")
    say("date", (defaults.object(forKey: "date") as? Date)?.timeIntervalSince1970 ?? 0)
    say("casts", (defaults.object(forKey: "whole") as? Double) ?? 0, (defaults.object(forKey: "yes") as? Int) ?? 0)
    say(
        "texts",
        ["YES", "tRue", "1", "12", "y", " yes"].map { text in
            defaults.set(text, forKey: "text")
            return defaults.bool(forKey: "text")
        })
    suite.set(7, forKey: "first")
    let own = suite.integer(forKey: "first")
    suite.removePersistentDomain(forName: "rules")
    say("suite", own, defaults.integer(forKey: "first"), suite.integer(forKey: "first"))
    let before = heard
    defaults.set(2.5, forKey: "half")
    say("told", heard - before)
    return lines
}

final class FeedReader: NSObject, XMLParserDelegate {
    private var lines: [String] = []
    func read(_ text: String) -> String {
        let parser = XMLParser(data: Data(text.utf8))
        parser.delegate = self
        return ([parser.parse() ? "good" : "bad"] + lines).joined(separator: "|")
    }
    func parser(
        _ parser: XMLParser, didStartElement elementName: String, namespaceURI: String?,
        qualifiedName qName: String?, attributes attributeDict: [String: String] = [:]
    ) { lines.append("<\(elementName)\(attributeDict["lat"] ?? "")") }
    func parser(_ parser: XMLParser, foundCharacters string: String) { lines.append(string) }
    func parser(
        _ parser: XMLParser, didEndElement elementName: String, namespaceURI: String?, qualifiedName qName: String?
    ) { lines.append(">\(elementName)") }
    func parser(_ parser: XMLParser, parseErrorOccurred parseError: Error) {
        lines.append("error \((parseError as NSError).code) line \(parser.lineNumber)")
    }
}

private func dates() -> [String] {
    let formatter = ISO8601DateFormatter()
    let moment = Date(timeIntervalSince1970: 1_700_000_000.25)
    formatter.timeZone = TimeZone(identifier: "Europe/Istanbul")
    let styles: [ISO8601DateFormatter.Options] = [
        .withInternetDateTime, [.withInternetDateTime, .withFractionalSeconds],
        [.withYear, .withWeekOfYear, .withDay, .withDashSeparatorInDate], [.withYear, .withDay],
    ]
    let written = styles.map { style in
        formatter.formatOptions = style
        return formatter.string(from: moment)
    }
    formatter.formatOptions = .withInternetDateTime
    let read = ["2023-11-14T19:13:20-03:00", "2023-2-30T00:00:00Z", "2023-11-14T22:13:20.5Z", "2023-11-14"].map {
        formatter.date(from: $0).map { "\(Int64($0.timeIntervalSince1970))" } ?? "nil"
    }
    return [written.joined(separator: " "), read.joined(separator: " ")]
}

/// What the last start left.
private let starts = UserDefaults.standard.integer(forKey: "starts")

@main struct FoundationsApp: App {
    var body: some Scene { WindowGroup { FoundationsView() } }
}

struct FoundationsView: View {
    @State private var lines: [String] = []
    @AppStorage("shown") private var shown = 0

    var body: some View {
        VStack(alignment: .leading) {
            Text("Starts \(starts), shown \(shown)")
            Button("Count") {
                UserDefaults.standard.set(starts + 1, forKey: "starts")
                UserDefaults.standard.set(shown + 1, forKey: "shown")
            }
            ForEach(lines, id: \.self) { Text($0) }
        }
        .onAppear {
            lines = defaultsRules() + dates()
            lines.append(FeedReader().read("<gpx><p lat='3'/><name>Ötzi &amp; Co</name><![CDATA[x<y]]></gpx>"))
            lines.append(FeedReader().read("<a>\n<b></a>"))
        }
    }
}
