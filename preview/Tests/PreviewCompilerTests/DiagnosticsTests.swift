import Testing

@testable import PreviewCompiler

@Suite struct DiagnosticsTests {
    @Test func readsMissingMembers() {
        let log = "/app/A.swift:7:10: error: value of type 'some View' has no member 'glow'\n"
        #expect(
            MissingMember.all(in: log)
                == [MissingMember(path: "/app/A.swift", line: 7, column: 10, type: "some View", name: "glow")])
    }

    @Test func errorsPointAtTheUsersFile() {
        let log = """
            /app/A.swift:1:2: warning: unused
                noise
            /app/A.swift:3:4: error: cannot find 'Chart' in scope
                Chart {}
                ^
            """
        let text = Diagnostics.readable(log, appleNames: ["Chart"])
        #expect(
            text == """
                /app/A.swift:3:4: cannot find 'Chart' in scope
                  Apple's SwiftUI has Chart, but the web preview does not support it yet.
                    Chart {}
                    ^
                """)
    }

    @Test func linkerErrorsStay() {
        let log = "wasm-ld: error: undefined symbol: f"
        #expect(Diagnostics.readable(log, appleNames: []) == log)
    }
}
