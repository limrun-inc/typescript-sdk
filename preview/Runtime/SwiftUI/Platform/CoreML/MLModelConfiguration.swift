public enum MLComputeUnits: Int, Sendable { case cpuOnly, cpuAndGPU, all, cpuAndNeuralEngine }
/// Lets code build that sets up a model. There is nothing to run one.
public final class MLModelConfiguration: NSObject, @unchecked Sendable {
    public var computeUnits = MLComputeUnits.all
    public var allowLowPrecisionAccumulationOnGPU = false
}
