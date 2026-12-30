import Foundation

/// All Metal files of an app, translated. Xcode makes one library of them, too.
struct ShaderFile {
    let code: String, functions: [ShaderTranslator.Function]

    /// Nil if the app has no Metal files.
    init?(_ project: Project) throws {
        let files = project.resources.map(\.url).filter { $0.pathExtension == "metal" }
        if files.isEmpty { return nil }
        var (code, functions) = ("diagnostic(off, derivative_uniformity);\n", [ShaderTranslator.Function]())
        for (n, file) in files.enumerated() {
            do {
                let one = try ShaderTranslator.translate(String(contentsOf: file, encoding: .utf8))
                code += n == 0 ? one.code : Self.renamed(one.code, n, keeping: one.functions.map(\.name))
                functions += one.functions
            } catch let e as ShaderFailure {
                throw Failure("\(Diagnostics.shortPath(file.path)):\(e.line):\(e.column): \(e.message)")
            }
        }
        (self.code, self.functions) = (code, functions)
    }
    /// Files keep their helpers to themselves, so two may use one name. In WGSL every name of the app ends with `_`.
    private static func renamed(_ code: String, _ file: Int, keeping shaders: [String]) -> String {
        code.replacing(/\b[A-Za-z]\w*_\b/) { name in
            shaders.contains(String(name.output.dropLast())) ? String(name.output) : "\(name.output)\(file)"
        }
    }

    /// The statement that hands the shaders to the runtime.
    var registration: String {
        let list = functions.map {
            "_ShaderFunction(name: \"\($0.name)\", isFragment: \($0.isFragment), buffers: \($0.buffers), "
                + "parameters: \($0.parameters.map { "\($0)" } ?? "nil"))"
        }
        return "_shaders = _ShaderLibrary(functions: [\(list.joined(separator: ", "))], code: \"\"\"\n\(code)\n\"\"\")"
    }
}
