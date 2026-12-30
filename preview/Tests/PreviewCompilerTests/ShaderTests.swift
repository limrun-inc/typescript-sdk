import Testing

@testable import PreviewCompiler

/// Turns Metal into WGSL. The browser tests show that what comes out runs: Examples/Canyon draws with it.
@Suite struct ShaderTests {
    /// The body of a fragment function that has a `float3 v`, a `float x` and an `int n`.
    private func body(_ code: String) throws -> String {
        let start = "float4 work(float3 v, float x, int n) {\n"
        let text = try ShaderTranslator.translate(start + code + "\nreturn float4(v, x); }").code
        let lines = text.split(separator: "\n").drop { !$0.hasPrefix("  var n_") }.dropFirst()
        return lines.prefix { !$0.hasPrefix("return") }.joined(separator: "\n")
    }
    private func failure(_ code: String) -> String? {
        do {
            _ = try ShaderTranslator.translate(code)
            return nil
        } catch let e as ShaderFailure { return "\(e.line):\(e.column): \(e.message)" } catch { return "\(error)" }
    }

    @Test func convertsNumbers() throws {
        #expect(try body("float a = n;") == "var a_: f32 = f32(n_);")
        #expect(try body("float a = 1, b = 2.f;") == "var a_: f32 = 1;\nvar b_: f32 = 2.0;")
        #expect(try body("x *= n + 1;") == "x_ = (x_ * f32((n_ + 1)));")
        #expect(try body("n++;") == "n_ = (n_ + 1);")
        let uints = try body("uint a = uint(n) % 3u;")
        #expect(uints == "var a_: u32 = (u32(n_) % 3u);")
    }

    @Test func spreadsNumbersOverVectors() throws {
        #expect(try body("v = max(v, 0.0);") == "v_ = max(v_, vec3<f32>(0.0));")
        #expect(try body("v = 2 * v;") == "v_ = (2 * v_);")
        #expect(try body("v = 1;") == "v_ = vec3<f32>(1);")
    }

    @Test func setsPartsOfVectors() throws {
        #expect(try body("v.x = 1;") == "v_.x = 1;")
        #expect(try body("v.zx = v.xy;") == "v_ = vec3<f32>((v_.xy).y, v_.y, (v_.xy).x);")
    }

    @Test func keepsTheOrderOfOperators() throws {
        #expect(try body("x = x - 1.0 - x * 2.0;") == "x_ = ((x_ - 1.0) - (x_ * 2.0));")
        #expect(
            try body("x = x > 1 && n < 2 ? 0.5 : x;")
                == "x_ = select(f32(x_), f32(0.5), ((x_ > 1) && (n_ < 2)));")
    }

    @Test func translatesLoopsAndBranches() throws {
        #expect(
            try body("for (int i = 0; i < 3; i++) if (n) x += i; else break;")
                == "for (var i_: i32 = 0; (i_ < 3); i_ = (i_ + 1)) {\nif (bool(n_)) {\nx_ = (x_ + f32(i_));\n}\nelse {\nbreak;\n}\n}"
        )
    }

    @Test func fillsArraysAndStructs() throws {
        #expect(
            try body("float2 a[] = {{1, 2}, float2(3)};")
                == "var a_: array<vec2<f32>, 2> = array<vec2<f32>, 2>(vec2<f32>(1, 2), vec2<f32>(3));")
    }

    @Test func putsNamesInForMacros() throws {
        #expect(
            try ShaderTranslator.translate("#define SIZE 2.5\nconstant float a = SIZE;").code.contains("a_: f32 = 2.5"))
    }

    @Test func givesStructsTheSizeTheyHaveInMetal() throws {
        let code = try ShaderTranslator.translate("struct A { float3 a; float b; packed_float3 c; };").code
        #expect(code.contains("@size(16) a_: vec3<f32>"))
        #expect(code.contains("c_: array<f32, 3>"))
    }

    @Test func findsTheBuffersOfShaders() throws {
        let (code, functions) = try ShaderTranslator.translate(
            """
            struct Out { float4 place [[position]]; float2 at; uint kind; };
            vertex Out go(uint id [[vertex_id]], const device float2 *points [[buffer(2)]], constant float &size [[buffer(0)]]) {
                Out out;
                out.place = float4(points[id] * size, 0, 1);
                return out;
            }
            fragment float4 paint(Out in [[stage_in]]) { return in.place; }
            """)
        #expect(functions.map(\.name) == ["go", "paint"])
        #expect(functions.map(\.buffers) == [[0, 2], []])
        #expect(code.contains("@group(0) @binding(2) var<storage, read> go_points_: array<vec2<f32>>;"))
        #expect(code.contains("@builtin(position) place_"))
        #expect(code.contains("@location(0) at_"))
        #expect(code.contains("@interpolate(flat) @location(1) kind_"))
    }

    @Test func pointsAtWhatItDoesNotKnow() {
        #expect(failure("float a(float x) {\n  return y; }") == "2:10: y is not known.")
        #expect(failure("float a(float3 x) { return x; }") == "1:28: float3 cannot be used as float.")
        #expect(
            failure("float a(float2 x, float3 y) { return dot(x, y); }")
                == "1:38: float2 and float3 do not fit together.")
        #expect(
            failure("fragment float4 a(texture2d<float> t [[texture(0)]]) {}")
                == "1:19: Textures are not supported yet.")
        #expect(failure("float a(float2 x) { return x.z; }") == "1:30: float2 has no member z.")
        #expect(failure("float a() { return 1 }") == "1:22: Expected ';' and found '}'.")
        #expect(
            failure("float a() { return tan2(1); }") == "1:20: The function tan2 is not known, or not supported yet.")
    }
}
