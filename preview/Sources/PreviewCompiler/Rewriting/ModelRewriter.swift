import SwiftSyntax

/// Writes out what SwiftData's `@Model` and `@ModelActor` stand for, because their macros only exist in Xcode.
enum ModelRewriter {
    typealias Change = (start: AbsolutePosition, end: AbsolutePosition, text: String)

    /// `@Model` becomes `@Observable`, which then tells views about changes. The model also gets a list of its
    /// properties, and tells our SwiftData about every change.
    static func model(_ n: ClassDeclSyntax, _ mark: AttributeSyntax) -> [Change] {
        var changes = [replace(mark, "@Observable"), conform(n.inheritanceClause, n.name, "PersistentModel")]
        var fields: [String] = []
        for member in n.memberBlock.members {
            if let start = member.decl.as(InitializerDeclSyntax.self), let body = start.body,
                !body.statements.description.contains("self.init(")
            {
                changes.append(
                    insert(
                        at: body.rightBrace.positionAfterSkippingLeadingTrivia,
                        body.statements.isEmpty ? " _made() " : "; _made() "))
            }
            // Indexes only make a database faster.
            if let macro = member.decl.as(MacroExpansionDeclSyntax.self),
                ["Index", "Unique"].contains(macro.macroName.text)
            {
                changes.append(replace(macro, ""))
            }
            guard let v = member.decl.as(VariableDeclSyntax.self), v.bindingSpecifier.text == "var",
                !v.modifiers.contains(where: { ["static", "class", "lazy"].contains($0.name.text) }),
                let b = v.bindings.first, v.bindings.count == 1, let name = b.pattern.as(IdentifierPatternSyntax.self)
            else { continue }
            let marks = v.attributes.compactMap { $0.as(AttributeSyntax.self) }
            if let mark = marks.first(where: { $0.attributeName.trimmedDescription == "Transient" }) {
                changes.append(replace(mark, ""))
                continue
            }
            guard let observer = observer(b, name.identifier.text) else { continue }
            changes.append(observer)
            var options = ""
            for mark in marks {
                switch mark.attributeName.trimmedDescription {
                case "Attribute":
                    if mark.arguments?.description.contains(".unique") == true { options += ", isUnique: true" }
                case "Relationship":
                    let given = mark.arguments?.as(LabeledExprListSyntax.self) ?? []
                    for label in ["deleteRule", "inverse"] {
                        guard let value = given.first(where: { $0.label?.text == label })?.expression else { continue }
                        options += ", \(label): \(value.trimmedDescription)"
                    }
                default: continue
                }
                changes.append(replace(mark, ""))
            }
            fields.append("_ModelField(\\\(n.name.text).\(name.identifier.text)\(options))")
        }
        changes.append(
            insert(
                at: n.memberBlock.leftBrace.endPositionBeforeTrailingTrivia,
                " @ObservationIgnored public let _state = _ModelState(); public static var _fields: [_ModelField] { ["
                    + fields.joined(separator: ", ").replacing("\n", with: " ") + "] };"))
        return changes
    }

    static func actor(_ n: ActorDeclSyntax, _ mark: AttributeSyntax) -> [Change] {
        // What a public protocol asks for has to be as public as the actor.
        let access = n.modifiers.map(\.name.text).first { ["public", "package"].contains($0) }.map { $0 + " " } ?? ""
        return [
            replace(mark, ""), conform(n.inheritanceClause, n.name, "ModelActor"),
            insert(
                at: n.memberBlock.leftBrace.endPositionBeforeTrailingTrivia,
                " \(access)nonisolated let modelContainer: ModelContainer; "
                    + "\(access)nonisolated let modelExecutor: any ModelExecutor; "
                    + "\(access)init(modelContainer: ModelContainer) { self.modelContainer = modelContainer; "
                    + "modelExecutor = DefaultSerialModelExecutor(modelContext: ModelContext(modelContainer)) };"),
        ]
    }

    /// Nil for a property without storage.
    private static func observer(_ b: PatternBindingSyntax, _ name: String) -> Change? {
        guard let block = b.accessorBlock else {
            return insert(at: b.endPositionBeforeTrailingTrivia, " { didSet { _changed(\\.\(name), oldValue) } }")
        }
        guard case .accessors(let list) = block.accessors,
            list.allSatisfy({ ["didSet", "willSet"].contains($0.accessorSpecifier.text) })
        else { return nil }
        if let set = list.first(where: { $0.accessorSpecifier.text == "didSet" }), let body = set.body {
            let old = set.parameters?.name.text ?? "oldValue"
            return insert(at: body.leftBrace.endPositionBeforeTrailingTrivia, " _changed(\\.\(name), \(old));")
        }
        return insert(
            at: block.rightBrace.positionAfterSkippingLeadingTrivia, " didSet { _changed(\\.\(name), oldValue) } ")
    }

    private static func conform(_ parents: InheritanceClauseSyntax?, _ name: TokenSyntax, _ to: String) -> Change {
        insert(
            at: (parents?.endPositionBeforeTrailingTrivia) ?? name.endPositionBeforeTrailingTrivia,
            (parents == nil ? ": " : ", ") + to)
    }
    private static func insert(at place: AbsolutePosition, _ text: String) -> Change { (place, place, text) }
    /// Keeps the lines that follow at their numbers.
    private static func replace(_ n: some SyntaxProtocol, _ text: String) -> Change {
        (
            n.positionAfterSkippingLeadingTrivia, n.endPositionBeforeTrailingTrivia,
            text + String(repeating: "\n", count: n.trimmedDescription.filter { $0 == "\n" }.count)
        )
    }
}
