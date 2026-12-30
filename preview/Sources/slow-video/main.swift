import Foundation
import Videos

// Turns what an iOS simulator recorded in slow motion into a 120 fps video at normal speed.
// Usage: slow-video <recording> <result>
let arguments = CommandLine.arguments
guard arguments.count == 3 else {
    print("Usage: slow-video <recording> <result>")
    exit(2)
}
do {
    // The slow motion of iOS simulators takes ten times as long.
    try await Video.speedUp(URL(fileURLWithPath: arguments[1]), times: 10, to: URL(fileURLWithPath: arguments[2]))
} catch {
    print("\(error)")
    exit(1)
}
