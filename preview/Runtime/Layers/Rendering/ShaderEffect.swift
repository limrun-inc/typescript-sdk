import Foundation
import Graphics

/// One of the app's own shaders that changes how a layer looks.
package struct ShaderEffect: Equatable, Sendable {
    /// All shaders of the app, in WGSL.
    nonisolated(unsafe) package static var library = ""
    /// WGSL that works out the color at `position`. It finds its values from `data[start]` on.
    package var call: String, values: [SIMD4<Float>]
    package var reach: CGSize
    package init(call: String, values: [SIMD4<Float>], reach: CGSize) {
        (self.call, self.values, self.reach) = (call, values, reach)
    }

    func blended(to end: ShaderEffect, _ t: Double) -> ShaderEffect {
        guard call == end.call, values.count == end.values.count else { return end }
        var now = end
        now.values = zip(values, end.values).map { $0 + ($1 - $0) * Float(t) }
        return now
    }

    /// Positions are points of the layer. The item's matrix leads from there to pixels of the picture.
    var shader: String {
        Self.library + commonShader + """

            var<private> item: u32;
            fn layerSample(p: vec2f) -> vec4f {
              let m = data[item + MATRIX];
              let n = data[item + MOVE];
              let at = vec2f(dot(m.xz, p) + n.x, dot(m.yw, p) + n.y) / (dot(n.zw, p) + 1);
              let uv = at / data[item + TARGET].xy;
              if (any(uv < vec2f(0)) || any(uv > vec2f(1))) { return vec4f(0); }
              return textureSampleLevel(first, linear, uv, 0);
            }
            @fragment fn fragment(in: Varying) -> @location(0) vec4f {
              item = in.item;
              let position = in.local;
              let start = u32(data[item + KIND].w);
              return \(call);
            }
            """
    }
}
