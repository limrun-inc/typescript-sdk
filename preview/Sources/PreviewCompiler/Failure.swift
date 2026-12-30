/// A problem to show to the person running the command, without a stack trace.
public struct Failure: Error, CustomStringConvertible {
    public let description: String
    init(_ description: String) { self.description = description }
}
