# Clean-room rules

This project reimplements SwiftUI's public behaviour without Apple's code. These rules keep it that way. They are working rules, not legal advice.

## Where knowledge may come from

Allowed:

- Apple's public documentation, WWDC sessions, sample code and articles, read to learn what an API does. Do not copy their code or text.
- Running public SwiftUI on a simulator or a device, and measuring what it draws. `Conformance/` does this.
- Running Apple's developer tools, such as `momc`, on our own files and comparing what they write.
- What the open-source Swift project publishes: the compiler, the standard library, Foundation and Observation.
- Web standards and browser documentation.

Not allowed, for anyone who writes code here:

- Disassembling, decompiling or tracing Apple's frameworks, or reading a dump made by others.
- Reading Apple's `.swiftinterface` files. They hold the bodies of inlinable functions, which are Apple's code.
- Leaked or confidential material.
- Copying from other SwiftUI reimplementations. Their origin is not ours to vouch for, and their licences differ.
- Apple's fonts, SF Symbols and other artwork.

If you have worked on SwiftUI at Apple, or have read its source, please do not contribute to `Runtime/`.

## Specify first, then implement

1. **Specify.** Describe the behaviour in `Specs/` in your own words: what goes in, what comes out, and the edges. Give the source of every statement.
2. **Record.** Add cases to `Conformance/` that show it, using only public SwiftUI, and run `Scripts/record-conformance.sh`.
3. **Implement.** Write the code in `Runtime/` from the spec and the recordings alone.

Use separate pull requests for steps 1–2 and step 3. For large features, have different people do them. The spec is then the only thing that passes between the person who studied iOS and the person who writes the code.

Every pull request to `Specs/` or `Runtime/` names its sources: the spec, the recordings or the public documentation. It also says that these rules were followed, with no Apple source, interface files or disassembly, and no code from other SwiftUI reimplementations.

## AI assistants

The same rules apply. Give an assistant the spec and the recordings, not Apple material. Nobody can list everything a model was trained on, so a person must check that its output follows the spec and does not reproduce known code.

## The one tool that reads an Apple file

`Scripts/list-apple-names.sh` runs on the developer's own Mac and extracts bare type and function names from the installed SDK. The compiler uses them to tell "SwiftUI has this, we do not" from a typing mistake. Nobody reads the files, the list stays in `.build`, and nothing from it is committed or shipped. Without it everything still works, but unknown modifiers are errors, not warnings.

## Origin of the first version

The first version was written in December 2026 by Claude, an AI model, directed by the maintainer. It used the model's general knowledge of SwiftUI's public API, and layout measured on an iOS 26.4 simulator. No Apple source, interface text, disassembly or other reimplementation was opened while writing it. It was written before these rules, so most of it has no spec yet. Anyone extending an area without a spec should write that spec first.
