import Foundation
import PreviewCompiler

// Show progress at once when the output goes to a file or another program.
setvbuf(stdout, nil, _IOLBF, 0)

let words = Array(CommandLine.arguments.dropFirst())
if words.isEmpty || !Set(words).isDisjoint(with: ["--help", "-h"]) || words == ["help"] {
    print(Arguments.usage)
    exit(0)
}
do {
    let arguments = try Arguments(words)
    let executable = Bundle.main.executableURL ?? URL(fileURLWithPath: CommandLine.arguments[0])
    let toolchain = try Toolchain.locate(executable: executable)
    let command = PreviewCommand(arguments: arguments, toolchain: toolchain)
    switch arguments.command {
    case .build: exit(command.build(to: URL(fileURLWithPath: arguments.output), optimize: true).error == nil ? 0 : 1)
    case .serve: try command.serve()
    case .stop: try RunningServers(toolchain).stop(port: arguments.port)
    default: try await PageCommand(arguments: arguments, servers: RunningServers(toolchain)).run()
    }
} catch {
    // What a command prints is for whoever reads the screen, so problems go elsewhere.
    FileHandle.standardError.write(Data("\(error)\n".utf8))
    exit(error is Arguments.Problem ? 2 : 1)
}
