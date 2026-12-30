/// Works on pictures of layers: blurs them, filters their colors and puts them back. The numbers are `Item.Effect`.
let effectShader =
    commonShader + """

        fn overlay(b: vec3f, s: vec3f) -> vec3f { return select(1 - 2 * (1 - b) * (1 - s), 2 * b * s, b <= vec3f(0.5)); }
        fn clipColor(c: vec3f) -> vec3f {
          let l = dot(c, vec3f(0.3, 0.59, 0.11));
          let low = min(c.r, min(c.g, c.b));
          let high = max(c.r, max(c.g, c.b));
          var r = c;
          if (low < 0) { r = l + (r - l) * l / (l - low); }
          if (high > 1) { r = l + (r - l) * (1 - l) / (high - l); }
          return r;
        }
        fn setLight(c: vec3f, l: f32) -> vec3f { return clipColor(c + l - dot(c, vec3f(0.3, 0.59, 0.11))); }
        fn setVivid(c: vec3f, s: f32) -> vec3f {
          let low = min(c.r, min(c.g, c.b));
          let high = max(c.r, max(c.g, c.b));
          return select((c - low) * s / max(high - low, 1e-6), vec3f(0), high <= low);
        }
        fn vivid(c: vec3f) -> f32 { return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); }
        fn light(c: vec3f) -> f32 { return dot(c, vec3f(0.3, 0.59, 0.11)); }

        // The formulas of the W3C's Compositing and Blending specification. The numbers are `Blend`.
        fn blend(mode: u32, b: vec3f, s: vec3f) -> vec3f {
          switch (mode) {
            case 1u: { return b * s; }
            case 2u: { return b + s - b * s; }
            case 3u: { return overlay(b, s); }
            case 4u: { return min(b, s); }
            case 5u: { return max(b, s); }
            case 6u: { return min(vec3f(1), b / max(1 - s, vec3f(1e-4))); }
            case 7u: { return 1 - min(vec3f(1), (1 - b) / max(s, vec3f(1e-4))); }
            case 8u: {
              let d = select(sqrt(b), ((16 * b - 12) * b + 4) * b, b <= vec3f(0.25));
              return select(b + (2 * s - 1) * (d - b), b - (1 - 2 * s) * b * (1 - b), s <= vec3f(0.5));
            }
            case 9u: { return overlay(s, b); }
            case 10u: { return abs(b - s); }
            case 11u: { return b + s - 2 * b * s; }
            case 12u: { return setLight(setVivid(s, vivid(b)), light(b)); }
            case 13u: { return setLight(setVivid(b, vivid(s)), light(b)); }
            case 14u: { return setLight(s, light(b)); }
            case 15u: { return setLight(b, light(s)); }
            case 16u: { return min(vec3f(1), b + s); }
            case 17u: { return max(vec3f(0), b + s - 1); }
            default: { return s; }
          }
        }

        @fragment fn fragment(in: Varying) -> @location(0) vec4f {
          let k = in.item;
          let info = data[k + KIND];
          let a = data[k + P0];
          let b = data[k + P1];
          let last = data[k + TARGET];
          // Where this point is in the picture: `uv` holds an offset and a scale.
          let place = data[k + UV];
          let uv = in.position.xy * place.zw + place.xy;
          switch (u32(info.x)) {
            // Shrinks by averaging. `a.xy` is one pixel of the source.
            case 0u: {
              let o = a.xy * a.z;
              return 0.25 * (textureSampleLevel(first, linear, uv + vec2f(-o.x, -o.y), 0)
                + textureSampleLevel(first, linear, uv + vec2f(o.x, -o.y), 0)
                + textureSampleLevel(first, linear, uv + vec2f(-o.x, o.y), 0)
                + textureSampleLevel(first, linear, uv + o, 0));
            }
            // One direction of a Gaussian blur, `a.xy` per step, `a.z` steps standard deviation.
            case 1u: {
              let reach = i32(min(ceil(a.z * 3), 32.0));
              var sum = vec4f(0);
              var weight = 0.0;
              for (var i = -reach; i <= reach; i++) {
                let w = exp(-0.5 * f32(i * i) / (a.z * a.z));
                sum += w * textureSampleLevel(first, linear, uv + a.xy * f32(i), 0);
                weight += w;
              }
              return sum / weight;
            }
            // Puts a picture back. `b.x` is where its color filters start, `b.y` the blend mode, `b.z` if it has a mask.
            case 2u: {
              var c = textureSampleLevel(first, linear, uv, 0);
              if (b.x > 0) {
                let m = u32(b.x);
                let rgb = vec4f(c.rgb / max(c.a, 1e-4), 1);
                c = vec4f(clamp(vec3f(dot(data[m], rgb), dot(data[m + 1], rgb), dot(data[m + 2], rgb)), vec3f(0), vec3f(1)) * c.a, c.a);
                // The least and the most alpha to keep, and what it becomes. Edges are one pixel wide.
                let keep = data[m + 3];
                if (keep.w > 0) {
                  let across = vec2f(textureSampleLevel(first, linear, uv + vec2f(place.z, 0), 0).a,
                    textureSampleLevel(first, linear, uv + vec2f(0, place.w), 0).a) - c.a;
                  let edge = max(length(across), 1e-4);
                  let share = saturate((c.a - keep.x) / edge + 0.5) * saturate((keep.y - c.a) / edge + 0.5);
                  c = vec4f(c.rgb / max(c.a, 1e-4), 1) * share * keep.z;
                }
              }
              let cover = clipCoverage(in.position.xy, info.z) * last.z;
              if (b.z > 0) { return c * textureSampleLevel(second, linear, uv, 0).a * cover; }
              c *= cover;
              let mode = u32(b.y);
              if (mode == 0) { return c; }
              // The pipeline of this mode replaces what is there, so it works out the whole result.
              let below = textureLoad(second, vec2i(in.position.xy), 0);
              if (mode == 18) { return vec4f(c.rgb * below.a + below.rgb * (1 - c.a), below.a); }
              if (mode == 19) { return below + c * (1 - below.a); }
              if (mode == 20) { return below * (1 - c.a); }
              let mixed = blend(mode, below.rgb / max(below.a, 1e-4), c.rgb / max(c.a, 1e-4));
              return vec4f((1 - below.a) * c.rgb + (1 - c.a) * below.rgb + c.a * below.a * mixed, c.a + below.a * (1 - c.a));
            }
            // The shape of a picture in one color, for shadows.
            case 3u: {
              let color = data[k + COLOR];
              let c = textureSampleLevel(first, linear, uv, 0).a * color.a;
              return vec4f(color.rgb, 1) * (c * clipCoverage(in.position.xy, info.z) * last.z);
            }
            default: { return vec4f(0); }
          }
        }
        """
