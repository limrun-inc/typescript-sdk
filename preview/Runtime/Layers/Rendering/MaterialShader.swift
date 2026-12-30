/// Draws materials from a blurred copy (`first`) and a sharp copy (`second`) of what lies behind them. The numbers are
/// `Item.Surface`. Specs/Materials describes what they imitate.
let materialShader =
    commonShader + """

        // Lets shapes that come close flow into each other.
        fn join(a: f32, b: f32, reach: f32) -> f32 {
          if (reach <= 0) { return min(a, b); }
          let h = max(reach - abs(a - b), 0.0) / reach;
          return min(a, b) - h * h * reach * 0.25;
        }

        fn shape(k: u32, p: vec2f) -> f32 {
          let more = data[k + MORE];
          let smoothness = data[k + TARGET].w;
          var d = rounded(p, data[k + RECT], data[k + RADII], smoothness);
          let start = u32(data[k + KIND].w);
          for (var i = 0u; i < u32(more.x); i++) {
            d = join(d, rounded(p, data[start + 2 * i], data[start + 2 * i + 1], smoothness), more.y);
          }
          return d;
        }

        @fragment fn fragment(in: Varying) -> @location(0) vec4f {
          let k = in.item;
          let p = in.local;
          let info = data[k + KIND];
          let unit = data[k + MORE].z;
          let last = data[k + TARGET];
          let tint = data[k + COLOR];
          let a = data[k + P0];   // saturation, rim, bend, highlight, or saturation, chroma, last of the tone
          let place = data[k + UV];
          let d = shape(k, p);
          // The shadow of glass: `a` holds its blur and offset. It does not show through the glass.
          if (info.x == 2) {
            let far = shape(k, p - a.yz) / a.x;
            // Close to the area under a normal curve.
            let dark = 1 / (1 + exp(1.7 * far));
            let open = 1 - clamp(0.5 - d * unit, 0.0, 1.0);
            return vec4f(tint.rgb, 1) * (tint.a * dark * open * clipCoverage(in.position.xy, info.z) * last.z);
          }
          let cover = clamp(0.5 - d * unit, 0.0, 1.0) * clipCoverage(in.position.xy, info.z) * last.z;
          if (cover <= 0) { return vec4f(0); }
          let isGlass = info.x == 1;
          var at = in.position.xy;
          var normal = vec2f(0);
          if (isGlass) {
            let e = 0.25;
            let slope = vec2f(shape(k, p + vec2f(e, 0)) - shape(k, p - vec2f(e, 0)),
              shape(k, p + vec2f(0, e)) - shape(k, p - vec2f(0, e)));
            normal = slope / max(length(slope), 1e-4);
            // The rim is a quarter round. Light that enters it at an angle leaves closer to the middle.
            // Where shapes flow together, the distance to the edge grows more slowly than the depth.
            let depth = d / clamp(length(slope) / (2 * e), 1e-3, 1.0);
            let t = clamp(1 + depth / max(a.y, 1e-3), 0.0, 1.0);
            let m = data[k + MATRIX];
            let push = -normal * a.z * min(1 - sqrt(max(1 - t * t, 0.0)), 0.5);
            at += vec2f(dot(m.xz, push), dot(m.yw, push));
          }
          let uv = at * place.zw + place.xy;
          var c = textureSampleLevel(first, linear, uv, 0);
          c = vec4f(c.rgb / max(c.a, 1e-3), 1);
          let gray = luminance(c.rgb);
          var rgb = gray + (c.rgb - gray) * a.x;
          let more = data[k + P1];   // lift and shade, or the first four numbers of the tone and a.z the last
          if (!isGlass) {
            rgb = clamp(rgb, vec3f(0), vec3f(1));
            let own = luminance(rgb);
            let tone = more.x + own * (more.y + own * (more.z + own * (more.w + own * a.z)));
            return vec4f(clamp(tone + a.y * (rgb - own), vec3f(0), vec3f(1)), 1) * cover;
          }
          rgb = mix(rgb, tint.rgb * (1 - more.y * (1 - gray)), tint.a) + more.x;
          // Light comes from the top left and leaves at the bottom right, so both edges shine.
          let facing = dot(normal, normalize(vec2f(-0.55, -0.83)));
          let edge = clamp(1 + d / 0.8, 0.0, 1.0);
          rgb += a.w * edge * (0.25 + 0.75 * facing * facing);
          return vec4f(clamp(rgb, vec3f(0), vec3f(1)), 1) * cover;
        }
        """
