import Foundation
import SwiftParser
import SwiftSyntax

/// What rewriting learned about a file.
struct Findings {
    struct Preview {
        var code: String
        var name: String
        /// The `#if` conditions around it, outermost first.
        var conditions: [String]

        /// The statement that adds this preview to the page's menu.
        func registration(defaultName: String) -> String {
            let title = (name.isEmpty ? defaultName : name).replacingOccurrences(of: "\"", with: "'")
            let active = conditions.filter { !$0.isEmpty }
            let line = "_previews.append(_Preview(\"\(title)\") { AnyView(\(code)) })"
            return (active.map { "#if \($0)" } + [line] + active.map { _ in "#endif" }).joined(separator: "\n")
        }
    }
    struct ModifierUse {
        var name: String
        var line: Int
        var file = ""

        var warning: String {
            "\(Diagnostics.shortPath(file)):\(line): .\(name) is not supported yet, so the preview ignores it"
        }
    }
    /// The type marked `@main`.
    var app: String?
    /// Colors that the app names itself, so the ones of its asset catalog must not take those names.
    var colors = Set<String>()
    /// What extensions of classes from a data model override, by the name of the class.
    var extensionOverrides: [String: [ExtensionOverride]] = [:]
    /// The app is a `UIApplicationDelegate`, as before SwiftUI's `App`.
    var startsWithDelegate = false
    var sceneDelegates: [String] = []
    var previews: [Preview] = []
    /// Every module a file names after `import`.
    var imports = Set<String>()
    var types = Set<String>()
    /// Those outside every other type.
    var outermostTypes = Set<String>()
    /// What to put after `import` for each public type of the module, by its name: `struct`, for example.
    var publicTypes: [String: String] = [:]
    /// Names that a file looks up while it runs, with `dlsym`.
    var symbols = Set<String>()
    var functions = Set<String>()
    /// Every method called on another expression, outside code that is off on iOS.
    var modifierUses: [ModifierUse] = []
    /// It uses keys or ciphers of CryptoKit.
    var encrypts = false
    var messages = MessageFindings()
}

/// Prepares one file for the web: expands Apple's preview macros, answers platform checks as iOS does,
/// and points Apple's UI imports at our module. Line numbers stay as they were.
final class SourceRewriter: SyntaxVisitor {
    static let ours: Set<String> = [
        "SwiftUI", "SwiftUICore", "Foundation", "UIKit", "Combine", "Dispatch", "os", "OSLog", "CoreGraphics",
        "QuartzCore", "UniformTypeIdentifiers", "CoreFoundation", "DeveloperToolsSupport", "Observation",
        "Metal", "MetalKit", "simd", "Darwin", "ImageIO", "CoreText", "Photos", "PhotosUI", "CoreTransferable",
        "CryptoKit", "CommonCrypto", "CoreImage", "AVFoundation", "AVKit", "CoreMedia", "CoreVideo", "Accelerate",
        "Accessibility",
        "Network", "AVFAudio", "AudioToolbox", "BackgroundTasks", "CoreML", "GameController", "LocalAuthentication",
        "SafariServices",
        "Security", "UserNotifications", "WebKit", "CoreHaptics", "MessageUI", "SwiftData", "CoreData", "CoreLocation",
        "MapKit",
        "Charts",
        "AuthenticationServices", "LinkPresentation", "MobileCoreServices", "ObjectiveC", "StoreKit", "WidgetKit",
        "ActivityKit", "AppIntents", "CoreMotion", "EventKit", "FoundationModels", "HealthKit", "TipKit",
        "Vision", "VisionKit", "CloudKit", "CoreSpotlight", "WatchConnectivity",
        "_MapKit_SwiftUI", "_PhotosUI_SwiftUI", "_StoreKit_SwiftUI", "_AVKit_SwiftUI",
        "Translation", "Speech", "VideoToolbox",
    ]
    /// Modules of other systems. Packages ask for them to tell where they run.
    static let foreign: Set<String> = [
        "AppKit", "Cocoa", "WatchKit", "WASILibc", "Glibc", "Musl", "Android", "Bionic", "WinSDK", "CRT", "ucrt",
        "JavaScriptKit", "XCTest",
        "FoundationEssentials", "FoundationNetworking", "FoundationXML", "FoundationInternationalization",
    ]
    private(set) var found = Findings()
    private var edits: [Edit] = []
    private var conditions: [String] = []
    private var words = Set<String>(), looksUpSymbols = false
    private let file: Int
    private let isIOS: Bool
    private let overrides: MessageOverrides
    private let clashes: [String: [String: String]]
    private let generated: Set<String>, ownTypes: Set<String>
    let source: String
    private let tree: SourceFileSyntax
    private let locations: SourceLocationConverter

    /// - Parameter file: The position of the file in the project, used to name generated types.
    /// - Parameter isIOS: Whether to answer questions about the platform as iOS does.
    /// - Parameter overrides: Methods that classes of this module override from an extension.
    /// - Parameter clashes: Public types of packages, by module, that share their name with one of Apple's.
    /// - Parameter ownTypes: Types of this module that share their name with one of Apple's modules.
    init(
        file: Int, source: String, isIOS: Bool = true, overrides: Set<String> = [],
        clashes: [String: [String: String]] = [:], generated: Set<String> = [], ownTypes: Set<String> = []
    ) {
        self.file = file
        self.isIOS = isIOS
        self.overrides = MessageOverrides(names: overrides)
        self.clashes = clashes
        self.generated = generated
        self.ownTypes = ownTypes
        self.source = source
        tree = Parser.parse(source: source)
        locations = SourceLocationConverter(fileName: "", tree: tree)
        super.init(viewMode: .sourceAccurate)
        walk(tree)
        // The linker has to know which names to keep, and any word in the file may be one.
        if looksUpSymbols { found.symbols = words }
        found.encrypts = Encryption.isUsed(in: source)
    }

    func rewritten() -> String { apply(edits, to: source) }

    private func put(_ n: some SyntaxProtocol, _ s: String) {
        put(n.positionAfterSkippingLeadingTrivia, n.endPositionBeforeTrailingTrivia, s)
    }
    private func put(_ a: AbsolutePosition, _ b: AbsolutePosition, _ s: String) {
        edits.append(Edit(range: a.utf8Offset..<b.utf8Offset, text: s))
    }

    override func visit(_ n: ImportDeclSyntax) -> SyntaxVisitorContinueKind {
        guard let module = n.path.first?.name.text else { return .skipChildren }
        found.imports.insert(module)
        if Self.ours.contains(module) {
            // What comes before `import`, such as `@_exported` or `public`, still holds. But many modules are one here,
            // and Swift refuses one that some files import as `internal` and others say nothing about.
            for modifier in n.modifiers where modifier.name.text != "public" { put(modifier, "") }
            var imports = "import SwiftUI"
            if module == "CryptoKit", let types = clashes[Encryption.module] {
                imports += "; import \(Encryption.module)" + Self.imports(of: types, from: Encryption.module)
            }
            put(n.importKeyword.positionAfterSkippingLeadingTrivia, n.endPositionBeforeTrailingTrivia, imports)
        } else if n.path.count == 1, n.importKindSpecifier == nil, let types = clashes[module] {
            // Apple's frameworks are many modules and ours is one, so a package's `Logger` would meet that of `os` in
            // files that never import `os`. Importing a type by its name puts it first.
            let end = n.endPositionBeforeTrailingTrivia
            put(end, end, Self.imports(of: types, from: module))
        }
        return .skipChildren
    }
    private static func imports(of types: [String: String], from module: String) -> String {
        types.sorted { $0.key < $1.key }.map { "; import \($0.value) \(module).\($0.key)" }.joined()
    }
    /// The module that has what the app calls by the name of one of Apple's.
    private func ownName(of module: String) -> String {
        module == "CryptoKit" && clashes[Encryption.module] != nil ? Encryption.module : "SwiftUI"
    }
    override func visit(_ n: MemberAccessExprSyntax) -> SyntaxVisitorContinueKind {
        if let b = n.base?.as(DeclReferenceExprSyntax.self), Self.ours.contains(b.baseName.text),
            b.baseName.text != "os", !ownTypes.contains(b.baseName.text)
        {
            put(b, ownName(of: b.baseName.text))
        }
        let name = n.declName.baseName.text
        if n.base?.is(SuperExprSyntax.self) == true, overrides.names.contains(where: { $0.hasPrefix(name + "(") }) {
            put(n.declName.baseName, MessageOverrides.parentName(name))
        }
        return .visitChildren
    }
    override func visit(_ n: DeclReferenceExprSyntax) -> SyntaxVisitorContinueKind {
        // Foundation has one that takes its own kind of bundle, which cannot be hidden.
        if n.baseName.text == "NSLocalizedString" { put(n.baseName, "_NSLocalizedString") }
        if n.baseName.text == "dlsym" { looksUpSymbols = true }
        return .visitChildren
    }
    override func visit(_ n: StringLiteralExprSyntax) -> SyntaxVisitorContinueKind {
        if let text = n.representedLiteralValue, text.wholeMatch(of: /[A-Za-z_]\w*/) != nil { words.insert(text) }
        return .visitChildren
    }
    override func visit(_ n: MemberTypeSyntax) -> SyntaxVisitorContinueKind {
        if let b = n.baseType.as(IdentifierTypeSyntax.self), Self.ours.contains(b.name.text),
            !ownTypes.contains(b.name.text)
        {
            put(b, ownName(of: b.name.text))
        }
        return .visitChildren
    }

    // MARK: Objective-C

    /// What only says something to Objective-C or to Interface Builder.
    private static let objectiveC: Set<String> = [
        "objc", "objcMembers", "nonobjc", "IBAction", "IBOutlet", "IBInspectable", "IBDesignable",
    ]
    override func visit(_ n: AttributeSyntax) -> SyntaxVisitorContinueKind {
        if Self.objectiveC.contains(n.attributeName.trimmedDescription) { put(n, "") }
        // The other kind, `@convention(c)`, means the same here.
        if n.trimmedDescription.contains(/^@convention\(\s*block/) { put(n, "") }
        if n.attributeName.trimmedDescription == "UIApplicationDelegateAdaptor" { makeDelegate(n) }
        if n.attributeName.trimmedDescription == "Query" { query(n) }
        if n.attributeName.trimmedDescription == "Guide", found.imports.contains("FoundationModels") { put(n, "") }
        return .visitChildren
    }
    /// `@Query var notes: [Note]` becomes `@Query<Note, [Note]> var notes: [Note]`. As a property wrapper it cannot find
    /// out what the list holds.
    private func query(_ n: AttributeSyntax) {
        guard let v = n.parent?.parent?.as(VariableDeclSyntax.self), let typed = typedQuery(v) else { return }
        put(n.attributeName, typed)
    }
    private func typedQuery(_ v: VariableDeclSyntax) -> String? {
        v.bindings.first?.typeAnnotation?.type.as(ArrayTypeSyntax.self).map {
            "Query<\($0.element.trimmedDescription), \($0.trimmedDescription)>"
        }
    }
    /// `@UIApplicationDelegateAdaptor(Delegate.self)` also gets a function that makes the delegate, because no object can
    /// be made from its type alone.
    private func makeDelegate(_ n: AttributeSyntax) {
        let given = n.arguments?.as(LabeledExprListSyntax.self)?.first?.expression
            .as(MemberAccessExprSyntax.self)?.base?.trimmedDescription
        let written = n.parent?.parent?.as(VariableDeclSyntax.self)?.bindings.first?.typeAnnotation?.type
            .trimmedDescription
        guard let type = given ?? written else { return }
        put(n, "@UIApplicationDelegateAdaptor(\(type).self, _make: { \(type)() })")
    }
    /// `#selector(tick)` becomes `Selector("tick", Self.tick)`, because no method can be found by its name.
    private func selector(_ n: some SyntaxProtocol, _ macro: String, _ args: LabeledExprListSyntax) -> Bool {
        guard macro == "selector", let argument = args.first else { return false }
        if let label = argument.label {
            // A property, which nothing here asks for by its name.
            let property =
                argument.expression.as(MemberAccessExprSyntax.self)?.declName
                ?? argument.expression
                .as(DeclReferenceExprSyntax.self)
            guard ["getter", "setter"].contains(label.text), let property else { return false }
            put(n, "Selector(\"\(property.trimmedDescription)\")")
            return true
        }
        var method = argument.expression.trimmedDescription
        if argument.expression.is(DeclReferenceExprSyntax.self) {
            method = "Self." + method
        } else if method.hasPrefix("self.") {
            method = "Self." + method.dropFirst(5)
        }
        let name =
            argument.expression.as(MemberAccessExprSyntax.self)?.declName.trimmedDescription
            ?? method.replacingOccurrences(of: "Self.", with: "")
        put(n, "Selector(\"\(name)\", \(method))")
        return true
    }
    /// Protocols with methods that Objective-C lets a type leave out. Ours have something for each of them to do.
    private static let delegates: Set<String> = ["urlSession", "urlSessionDidFinishEvents"]

    override func visit(_ n: FunctionCallExprSyntax) -> SyntaxVisitorContinueKind {
        if let optional = n.calledExpression.as(OptionalChainingExprSyntax.self),
            let member = optional.expression.as(MemberAccessExprSyntax.self),
            Self.delegates.contains(member.declName.baseName.text)
        {
            put(optional.questionMark, "")
        }
        // The open-source Foundation lacks it, and an extension cannot add it.
        if n.arguments.isEmpty, n.trailingClosure == nil, let left = n.leftParen,
            n.calledExpression.trimmedDescription == "NSAttributedString"
        {
            put(left, "(string: \"\"")
        }
        // Foundation's own function does not know the plural forms that NSLocalizedString finds.
        if n.calledExpression.trimmedDescription == "String", let format = n.arguments.first, let label = format.label,
            label.text == "format", format.expression.trimmedDescription.contains("NSLocalizedString(")
        {
            put(label, "_localizedFormat")
        }
        if !isOff, let member = n.calledExpression.as(MemberAccessExprSyntax.self), member.base != nil {
            let line = locations.location(for: member.declName.positionAfterSkippingLeadingTrivia).line
            found.modifierUses.append(.init(name: member.declName.baseName.text, line: line))
        }
        return .visitChildren
    }

    // MARK: Platform checks
    /// Whether this is code for another system.
    private var isOff: Bool {
        conditions.contains { condition in
            condition.components(separatedBy: " && ").contains { $0 == "(false)" || $0 == "!(true)" }
        }
    }
    private func platform(_ e: ExprSyntax) {
        guard isIOS else { return }
        if let c = e.as(FunctionCallExprSyntax.self),
            let f = c.calledExpression.as(DeclReferenceExprSyntax.self)?.baseName.text,
            let a = c.arguments.first?.expression.trimmedDescription
        {
            switch (f, a) {
            case ("os", "iOS"), ("targetEnvironment", "simulator"): put(c, "true")
            case ("os", _), ("targetEnvironment", _): put(c, "false")
            // The compiler knows whether a package or a part of Swift is there.
            case ("canImport", _) where Self.ours.contains(a): put(c, "true")
            case ("canImport", _) where Self.foreign.contains(a): put(c, "false")
            default: break
            }
        } else {
            for k in e.children(viewMode: .sourceAccurate) {
                if let x = k.as(ExprSyntax.self) {
                    platform(x)
                } else {
                    for y in k.children(viewMode: .sourceAccurate) {
                        if let x = y.as(ExprSyntax.self) {
                            platform(x)
                        } else if let l = y.as(LabeledExprSyntax.self) {
                            platform(l.expression)
                        }
                    }
                }
            }
        }
    }
    private func rewritten(_ e: ExprSyntax) -> String {
        var s = e.trimmedDescription
        guard isIOS else { return s }
        for match in s.matches(of: /canImport\((\w+)\)/).reversed() {
            let module = String(match.1)
            if Self.ours.contains(module) || Self.foreign.contains(module) {
                s.replaceSubrange(match.range, with: Self.ours.contains(module) ? "true" : "false")
            }
        }
        return s.replacingOccurrences(
            of: #"\bos\(iOS\)|targetEnvironment\(simulator\)"#, with: "true", options: .regularExpression
        ).replacingOccurrences(
            of: #"\b(os|targetEnvironment)\(\w+\)"#, with: "false", options: .regularExpression)
    }
    override func visit(_ n: IfConfigDeclSyntax) -> SyntaxVisitorContinueKind {
        var not: [String] = []
        for c in n.clauses {
            var here = not
            if let e = c.condition {
                platform(e)
                let t = "(\(rewritten(e)))"
                here.append(t)
                not.append("!" + t)
            }
            conditions.append(here.joined(separator: " && "))
            if let x = c.elements { walk(x) }
            conditions.removeLast()
        }
        return .skipChildren
    }

    // MARK: Declarations
    override func visit(_ n: StructDeclSyntax) -> SyntaxVisitorContinueKind {
        publish(n, n.name.text, "struct", n.modifiers)
        makeGenerable(n.attributes, n.inheritanceClause, before: n.genericWhereClause, n.memberBlock)
        return type(n.name.text, n.attributes, n.inheritanceClause)
    }
    override func visit(_ n: ClassDeclSyntax) -> SyntaxVisitorContinueKind {
        publish(n, n.name.text, "class", n.modifiers)
        for f in MessageOverrides.functions(in: n.memberBlock.members) {
            guard let word = f.modifiers.first(where: { $0.name.text == "override" }) else { continue }
            found.messages.overrides.insert(MessageOverrides.name(f))
            guard overrides.contains(f), let parents = n.inheritanceClause else { continue }
            put(word, "")
            put(f.name, MessageOverrides.ownName(f))
            let end = parents.endPositionBeforeTrailingTrivia
            put(end, end, MessageOverrides.conformance(f))
        }
        if let mark = attribute("Model", n.attributes) {
            ModelRewriter.model(n, mark).forEach { put($0.start, $0.end, $0.text) }
        }
        return type(n.name.text, n.attributes, n.inheritanceClause)
    }
    /// Managed objects are made from their class alone, which in Swift takes an initializer that is required.
    override func visit(_ n: InitializerDeclSyntax) -> SyntaxVisitorContinueKind {
        if let word = n.modifiers.first(where: { $0.name.text == "override" }),
            n.signature.parameterClause.parameters.map(\.firstName.text) == ["entity", "insertInto"]
        {
            put(word, "required")
        }
        return .visitChildren
    }
    override func visit(_ n: EnumDeclSyntax) -> SyntaxVisitorContinueKind {
        publish(n, n.name.text, "enum", n.modifiers)
        makeGenerable(n.attributes, n.inheritanceClause, before: n.genericWhereClause, n.memberBlock)
        return type(n.name.text, n.attributes, n.inheritanceClause)
    }
    override func visit(_ n: ActorDeclSyntax) -> SyntaxVisitorContinueKind {
        publish(n, n.name.text, "class", n.modifiers)
        if let mark = attribute("ModelActor", n.attributes) {
            ModelRewriter.actor(n, mark).forEach { put($0.start, $0.end, $0.text) }
        }
        return type(n.name.text, n.attributes, n.inheritanceClause)
    }
    /// `@Generable struct Recipe` becomes `struct Recipe: Generable`.
    private func makeGenerable(
        _ attributes: AttributeListSyntax, _ parents: InheritanceClauseSyntax?,
        before condition: GenericWhereClauseSyntax?,
        _ members: MemberBlockSyntax
    ) {
        guard found.imports.contains("FoundationModels"), let mark = attribute("Generable", attributes) else { return }
        put(mark, "")
        let before =
            parents?.lastToken(viewMode: .sourceAccurate)
            ?? (condition?.firstToken(viewMode: .sourceAccurate)
            ?? members.leftBrace).previousToken(viewMode: .sourceAccurate)
        guard let place = before?.endPositionBeforeTrailingTrivia else { return }
        put(place, place, parents == nil ? ": Generable" : ", Generable")
    }
    private func attribute(_ name: String, _ all: AttributeListSyntax) -> AttributeSyntax? {
        all.compactMap { $0.as(AttributeSyntax.self) }.first { $0.attributeName.trimmedDescription == name }
    }
    override func visit(_ n: ProtocolDeclSyntax) -> SyntaxVisitorContinueKind {
        publish(n, n.name.text, "protocol", n.modifiers)
        return .visitChildren
    }
    override func visit(_ n: TypeAliasDeclSyntax) -> SyntaxVisitorContinueKind {
        publish(n, n.name.text, "typealias", n.modifiers)
        return .visitChildren
    }
    private func publish(_ n: some SyntaxProtocol, _ name: String, _ kind: String, _ modifiers: DeclModifierListSyntax)
    {
        // Only what is outside every other type can be imported by its name.
        var parent = n.parent
        while let p = parent, !p.is(MemberBlockSyntax.self), !p.is(CodeBlockSyntax.self) { parent = p.parent }
        guard parent == nil, !isOff else { return }
        found.outermostTypes.insert(name)
        if modifiers.contains(where: { ["public", "open"].contains($0.name.text) }) { found.publicTypes[name] = kind }
    }
    override func visit(_ n: VariableDeclSyntax) -> SyntaxVisitorContinueKind {
        if let mark = attribute("NSManaged", n.attributes) { manage(n, mark) }
        return .visitChildren
    }
    /// `@NSManaged var name: String?` gets code that asks our Core Data for the value.
    private func manage(_ n: VariableDeclSyntax, _ mark: AttributeSyntax) {
        put(mark, "")
        for b in n.bindings where b.accessorBlock == nil {
            guard let name = b.pattern.as(IdentifierPatternSyntax.self)?.identifier.identifier?.name else { continue }
            let end = (b.typeAnnotation.map { $0.endPositionBeforeTrailingTrivia }) ?? b.endPositionBeforeTrailingTrivia
            put(end, end, " { \(DataModel.accessors(name)) }")
        }
    }
    /// `@NSManaged func addToItems(_ value: Item)` and the other methods that Xcode writes for a relation.
    private func manage(_ n: FunctionDeclSyntax, _ mark: AttributeSyntax) {
        guard n.body == nil, let first = n.signature.parameterClause.parameters.first else { return }
        put(mark, "")
        let labels = n.signature.parameterClause.parameters.map { $0.firstName.text }
        let kinds = [("addTo", "_add"), ("insertInto", "_add"), ("removeFrom", "_remove"), ("replace", "_replace")]
        guard let (start, call) = kinds.first(where: { n.name.text.hasPrefix($0.0) }) else { return }
        let relation = n.name.text.dropFirst(start.count)
        let name = relation.prefix(1).lowercased() + relation.dropFirst()
        let values = n.signature.parameterClause.parameters.map { ($0.secondName ?? $0.firstName).text }
        let given = zip(labels, values).map { $0 == "_" ? $1 : "\($0): \($1)" }.joined(separator: ", ")
        // Several at a time only come from Interface Builder's days, with a set of indexes.
        let isPlain = first.type.trimmedDescription != "NSIndexSet" && !given.contains("NSIndexSet")
        let end = n.endPositionBeforeTrailingTrivia
        put(end, end, isPlain ? " { \(call)(\"\(name)\", \(given)) }" : " { fatalError() }")
    }
    override func visit(_ n: FunctionDeclSyntax) -> SyntaxVisitorContinueKind {
        found.functions.insert(n.name.text)
        if let mark = attribute("NSManaged", n.attributes) { manage(n, mark) }
        // Many apps extend `UIWindow` to hear of a shake. Swift cannot override in an extension without Objective-C, and
        // nobody can shake a page.
        if ["motionBegan", "motionEnded", "motionCancelled"].contains(n.name.text),
            n.parent?.parent?.parent?.parent?.is(ExtensionDeclSyntax.self) == true
        {
            put(n, String(repeating: "\n", count: n.trimmedDescription.filter { $0 == "\n" }.count))
            return .skipChildren
        }
        return .visitChildren
    }
    private func type(_ name: String, _ attrs: AttributeListSyntax, _ inherits: InheritanceClauseSyntax?)
        -> SyntaxVisitorContinueKind
    {
        found.types.insert(name)
        let parents = inherits?.inheritedTypes.map { $0.type.trimmedDescription } ?? []
        for a in attrs {
            guard let a = a.as(AttributeSyntax.self),
                ["main", "UIApplicationMain"].contains(a.attributeName.trimmedDescription)
            else { continue }
            if parents.contains(where: { ["App", "SwiftUI.App"].contains($0) }) {
                put(a, "")
                found.app = name
            } else if parents.contains("UIApplicationDelegate") {
                put(a, "")
                found.app = name
                found.startsWithDelegate = true
            }
        }
        if parents.contains(where: { ["UIWindowSceneDelegate", "UISceneDelegate"].contains($0) }) {
            found.sceneDelegates.append(name)
        }
        if parents.contains("PreviewProvider") {
            found.previews.append(
                .init(
                    code: name + ".previews", name: name.replacingOccurrences(of: "_Previews", with: ""),
                    conditions: conditions))
        }
        return .visitChildren
    }

    override func visit(_ n: ExtensionDeclSyntax) -> SyntaxVisitorContinueKind {
        let type = n.extendedType.trimmedDescription
        if ["Color", "UIColor", "ShapeStyle"].contains(type) {
            for v in n.memberBlock.members.compactMap({ $0.decl.as(VariableDeclSyntax.self) }) {
                found.colors.formUnion(v.bindings.map(\.pattern.trimmedDescription))
            }
        }
        for f in MessageOverrides.functions(in: n.memberBlock.members) {
            if generated.contains(type), f.signature.parameterClause.parameters.isEmpty,
                let word = f.modifiers.first(where: { $0.name.text == "override" })
            {
                let own = ExtensionOverride(name: f.name.text, canThrow: f.signature.effectSpecifiers != nil)
                put(word, "")
                put(f.name, own.ownName)
                found.extensionOverrides[type, default: []].append(own)
                continue
            }
            let isMessage = f.attributes.contains {
                $0.as(AttributeSyntax.self)?.attributeName.trimmedDescription == "objc"
            }
            guard isMessage else { continue }
            found.messages.extensions.insert(MessageOverrides.name(f))
            guard overrides.contains(f) else { continue }
            let start =
                f.modifiers.first?.positionAfterSkippingLeadingTrivia
                ?? f.funcKeyword.positionAfterSkippingLeadingTrivia
            put(start, start, MessageOverrides.dispatcher(f))
            put(f.name, MessageOverrides.parentName(f.name.text))
            put(n.endPositionBeforeTrailingTrivia, n.endPositionBeforeTrailingTrivia, MessageOverrides.declaration(f))
        }
        let keys = [
            "EnvironmentValues": "EnvironmentKey", "Transaction": "TransactionKey", "FocusedValues": "FocusedValueKey",
            "ContainerValues": "ContainerValueKey",
        ]
        guard let proto = keys[n.extendedType.trimmedDescription] else { return .visitChildren }
        for m in n.memberBlock.members {
            guard let v = m.decl.as(VariableDeclSyntax.self),
                let e = v.attributes.compactMap({ $0.as(AttributeSyntax.self) }).first(where: {
                    $0.attributeName.trimmedDescription == "Entry"
                }), let b = v.bindings.first
            else { continue }
            let id = b.pattern.trimmedDescription
            let val = b.initializer?.value.trimmedDescription ?? "nil"
            put(e, "")
            // A focused value is always optional, and its key has the type inside.
            if proto == "FocusedValueKey" {
                guard let type = b.typeAnnotation?.type.as(OptionalTypeSyntax.self)?.wrappedType else { continue }
                put(
                    b,
                    "\(id): (\(type))? { get { self[__Key_\(id).self] } set { self[__Key_\(id).self] = newValue } }; private struct __Key_\(id): \(proto) { typealias Value = \(type) }"
                )
                continue
            }
            guard let t = b.typeAnnotation?.type.trimmedDescription ?? Self.guess(b.initializer?.value) else {
                // The compiler finds out the type, which then has to be as visible as the value.
                let access = v.modifiers.first { $0.name.text == "public" }.map { _ in "public " } ?? ""
                put(
                    b,
                    "\(id): __Key_\(id).Value { get { self[__Key_\(id).self] } set { self[__Key_\(id).self] = newValue } }; \(access)struct __Key_\(id): \(proto) { \(access)nonisolated(unsafe) static let defaultValue = \(val) }"
                )
                continue
            }
            put(
                b,
                "\(id): \(t) { get { self[__Key_\(id).self] } set { self[__Key_\(id).self] = newValue } }; private struct __Key_\(id): \(proto) { static var defaultValue: \(t) { \(val) } }"
            )
        }
        return .visitChildren
    }
    private static func guess(_ e: ExprSyntax?) -> String? {
        guard let e else { return nil }
        if e.is(BooleanLiteralExprSyntax.self) { return "Bool" }
        if e.is(StringLiteralExprSyntax.self) { return "String" }
        if e.is(IntegerLiteralExprSyntax.self) { return "Int" }
        if e.is(FloatLiteralExprSyntax.self) { return "Double" }
        if let c = e.as(FunctionCallExprSyntax.self) {
            let s = c.calledExpression.trimmedDescription
            return s.first?.isUppercase == true ? s : nil
        }
        if let m = e.as(MemberAccessExprSyntax.self), let b = m.base?.trimmedDescription, b.first?.isUppercase == true {
            return b
        }
        return nil
    }

    /// `#Predicate<Note> { $0.isDone }` becomes `_predicate(Note.self) { $0.isDone }`.
    private func predicate(_ n: MacroExpansionExprSyntax) {
        let type = n.genericArgumentClause?.arguments.trimmedDescription
        let end = n.trailingClosure?.positionAfterSkippingLeadingTrivia ?? n.endPositionBeforeTrailingTrivia
        put(n.positionAfterSkippingLeadingTrivia, end, "_predicate" + (type.map { "(\($0).self) " } ?? " "))
    }

    // MARK: Previews
    override func visit(_ n: MacroExpansionDeclSyntax) -> SyntaxVisitorContinueKind {
        preview(n, n.macroName.text, n.arguments, n.trailingClosure)
    }
    override func visit(_ n: MacroExpansionExprSyntax) -> SyntaxVisitorContinueKind {
        if selector(n, n.macroName.text, n.arguments) { return .skipChildren }
        if n.macroName.text == "Predicate" { predicate(n) }
        // `#keyPath(Item.list.title)` is "list.title". Objective-C would check that the names are there.
        if n.macroName.text == "keyPath", let path = n.arguments.first?.expression.trimmedDescription {
            let names = path.split(separator: ".").drop { $0.first?.isUppercase == true || $0 == "self" }
            put(n, "\"\(names.joined(separator: "."))\"")
            return .skipChildren
        }
        return preview(n, n.macroName.text, n.arguments, n.trailingClosure)
    }
    private func preview(
        _ n: some SyntaxProtocol, _ macro: String, _ args: LabeledExprListSyntax, _ body: ClosureExprSyntax?
    ) -> SyntaxVisitorContinueKind {
        guard macro == "Preview", let body else { return .visitChildren }
        let id = "__Preview_\(file)_\(found.previews.count)"
        var state = ""
        var moved: Set<SyntaxIdentifier> = []
        for s in body.statements {
            if let v = s.item.as(VariableDeclSyntax.self), let a = v.attributes.first?.as(AttributeSyntax.self),
                a.attributeName.trimmedDescription == "Previewable"
            {
                moved.insert(s.id)
                var written = v.trimmedDescription.replacingOccurrences(of: "@Previewable", with: "")
                if let query = typedQuery(v) { written.replace("@Query", with: "@" + query) }
                state +=
                    written.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "\n", with: " ")
                    + "; "
                put(v, String(repeating: "\n", count: v.trimmedDescription.filter { $0 == "\n" }.count))
            }
        }
        // Those after the label, as `#Preview("Name", traits: .landscapeLeft, .modifier(Example()))` has them.
        let traits = args.drop { $0.label?.text != "traits" }.map {
            ", " + $0.expression.trimmedDescription.replacing("\n", with: " ")
        }.joined()
        put(
            n.positionAfterSkippingLeadingTrivia, body.leftBrace.endPositionBeforeTrailingTrivia,
            "struct \(id): View { \(state)var body: some View { _previewed(AnyView(content)\(traits)) }; "
                + "@ViewBuilder var content: any View {"
                + String(repeating: "\n", count: args.description.filter { $0 == "\n" }.count))
        put(body.rightBrace, "} }")
        let title = args.first { $0.label == nil }?.expression.as(StringLiteralExprSyntax.self)?.segments.description
        found.previews.append(.init(code: id + "()", name: title ?? "", conditions: conditions))
        for s in body.statements where !moved.contains(s.id) { walk(s) }
        return .skipChildren
    }
}
