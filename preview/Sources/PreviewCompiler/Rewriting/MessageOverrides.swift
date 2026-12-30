import Foundation
import SwiftSyntax

/// Methods that a class overrides although an extension of its parent declares them.
///
/// Objective-C finds every method while the app runs, so there `@objc` makes this possible. Swift on the web needs help:
/// each class that overrides such a method says so with a protocol, and the method in the extension asks for it first.
struct MessageOverrides {
    /// The methods of a module that need this, such as `reload(animated:)`.
    let names: Set<String>

    static func name(_ n: FunctionDeclSyntax) -> String {
        n.name.text + "(" + n.signature.parameterClause.parameters.map { $0.firstName.text + ":" }.joined() + ")"
    }
    private static func identifier(_ name: String) -> String {
        name.map { $0.isLetter || $0.isNumber ? String($0) : "_" }.joined()
    }
    private static func protocolName(_ n: FunctionDeclSyntax) -> String { "_Overrides_" + identifier(name(n)) }
    static func ownName(_ n: FunctionDeclSyntax) -> String { "_own_" + n.name.text }
    static func parentName(_ name: String) -> String { "_parent_" + name }

    func contains(_ n: FunctionDeclSyntax) -> Bool { names.contains(Self.name(n)) }

    /// The functions among members, also those inside `#if`.
    static func functions(in members: MemberBlockItemListSyntax) -> [FunctionDeclSyntax] {
        members.flatMap { member -> [FunctionDeclSyntax] in
            if let function = member.decl.as(FunctionDeclSyntax.self) { return [function] }
            return member.decl.as(IfConfigDeclSyntax.self)?.clauses.flatMap { clause in
                clause.elements?.as(MemberBlockItemListSyntax.self).map(functions) ?? []
            } ?? []
        }
    }

    /// The method that the app calls. It goes in front of the extension's own, which gets another name.
    static func dispatcher(_ n: FunctionDeclSyntax) -> String {
        let effects = n.signature.effectSpecifiers
        let before = (effects?.throwsClause == nil ? "" : "try ") + (effects?.asyncSpecifier == nil ? "" : "await ")
        let arguments = n.signature.parameterClause.parameters.map { p in
            let label = p.firstName.text == "_" ? "" : p.firstName.text + ": "
            return label + (p.type.trimmedDescription.hasPrefix("inout ") ? "&" : "")
                + (p.secondName ?? p.firstName).text
        }.joined(separator: ", ")
        let modifiers = n.modifiers.map { $0.trimmedDescription + " " }.joined()
        return
            "\(modifiers)func \(n.name.text)\(n.signature.trimmedDescription.replacingOccurrences(of: "\n", with: " ")) "
            + "{ if let own = self as? any \(protocolName(n)) { return \(before)own.\(ownName(n))(\(arguments)) }; "
            + "return \(before)\(parentName(n.name.text))(\(arguments)) }; "
    }
    /// What a class that overrides the method conforms to.
    static func declaration(_ n: FunctionDeclSyntax) -> String {
        let parameters = n.signature.parameterClause.parameters.map { p in
            [p.firstName.text, p.secondName?.text].compactMap { $0 }.joined(separator: " ") + ": "
                + p.type.trimmedDescription
        }.joined(separator: ", ")
        let rest = [n.signature.effectSpecifiers?.trimmedDescription, n.signature.returnClause?.trimmedDescription]
            .compactMap { $0 }.joined(separator: " ")
        return "; protocol \(protocolName(n)) { func \(ownName(n))(\(parameters)) \(rest) }"
    }
    static func conformance(_ n: FunctionDeclSyntax) -> String { ", @preconcurrency \(protocolName(n))" }
}

/// Finds which methods of a module need help.
struct MessageFindings {
    /// `@objc` methods in extensions, and methods with `override`.
    var extensions = Set<String>(), overrides = Set<String>()
    var all: Set<String> { extensions.union(overrides) }
    var needed: Set<String> { extensions.intersection(overrides) }

    mutating func formUnion(_ other: Self) {
        extensions.formUnion(other.extensions)
        overrides.formUnion(other.overrides)
    }
}

/// A method without parameters that an extension overrides, as only Objective-C can.
struct ExtensionOverride: Equatable {
    var name: String, canThrow: Bool
    var ownName: String { "_own_" + name }
    /// The method of the class, which calls the one in the extension.
    var dispatcher: String {
        "override public func \(name)() \(canThrow ? "throws " : ""){ \(canThrow ? "try " : "")\(ownName)() }"
    }
}
