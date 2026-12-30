# Packages, strings and files

What `Sources/PreviewCompiler` does with everything of an app that is not its own Swift code.

## Swift packages

An app gets packages from the references in its Xcode project. In a folder without a project, every folder with a `Package.swift` is one. You can also open a package itself. Then the preview shows the `#Preview`s of the first target that has any, or of `--target`.

1. `PackageGraph` writes a small package that depends on all of them and lets `swift package` fetch and choose versions. If Xcode has a `Package.resolved`, its versions are used. The answers are kept in `.build/apps/<app>-packages` until a manifest changes.
2. From what the app imports follows which targets it needs. Others are never built.
3. `PackageBuild` compiles each target into a module of its own, as many at a time as possible. A target that did not change stays as it was. C and C++ work too.

Many packages without a user interface know several systems, WebAssembly among them. They are told the truth about where they run. Packages with one are told that they run on iOS, as apps are. If one way does not compile, the other is tried.

Packages from the network are built as releases, without `DEBUG`, as Xcode builds an app for others. Packages in the app's own folder have it.

CryptoKit is a package too. The runtime has its hashes. An app or package that uses keys, ciphers or signatures gets [swift-crypto](https://github.com/apple/swift-crypto), where Apple publishes the same API for other systems. The first build then takes about half a minute longer.

Three habits of packages need help from the compiler:

- **Names.** Apple's frameworks are many modules and ours is one. If a package has a public type with the name of one of ours, such as `Logger`, files that import it get the package's.
- **Methods from extensions.** Swift lets a class override a method that an extension declares only if it is `@objc`, which WebAssembly does not have. `MessageOverrides` turns such a method into one that asks the object's class first.
- **`dlsym`.** The linker exports the C variables whose names appear in a file that calls it.

[Nuke](https://github.com/kean/Nuke), [Kingfisher](https://github.com/onevcat/Kingfisher) and [MarkdownUI](https://github.com/gonzalezreal/swift-markdown-ui) were tried and work. Lottie does not: it needs `Compression`.

What cannot work: targets in Objective-C, compiled frameworks (`.binaryTarget`), macros, build plugins, and packages that need a framework the runtime lacks. The build says which one it is.

## Files

`BundleWriter` puts the files in `bundle/` next to the page and lists them in `bundle.json`. `Web/loader/files.js` shows them to the app as `/Main.app`, so `Bundle`, `Data(contentsOf:)` and `FileManager` work. A file is fetched when the app first reads it. A package has a bundle of its own inside, which `Bundle.module` opens.

The app can also write, to the same folders as on iOS. **What it writes is gone after a reload.** `UserDefaults` and `@AppStorage` last.

`Info.json` in a bundle has what Xcode would put in `Info.plist`.

## Strings

`StringTables` reads `.xcstrings`, `.strings` and `.stringsdict` and writes them in one form, one file for each language and table. The runtime looks texts up in `Text/LocalizedText.swift`, by the rules in [Specs/Text/Localization.md](../Specs/Text/Localization.md). The page knows which plural form goes with a number.

The app starts in the browser's language. The menu at the top of the page changes it, and so does `?language=fr`.
