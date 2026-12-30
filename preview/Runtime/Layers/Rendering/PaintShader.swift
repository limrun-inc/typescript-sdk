/// Draws shapes, lines, glyphs, images and shadows. The numbers are `Item.Kind`.
let paintShader =
    commonShader + """

        fn erf(x: f32) -> f32 {
          let a = abs(x);
          let t = 1 + (0.278393 + (0.230389 + 0.078108 * a * a) * a) * a;
          let s = t * t;
          return sign(x) * (1 - 1 / (s * s));
        }

        // A rounded rectangle blurred by a Gaussian: exact across, and added up in steps down.
        fn shadow(p: vec2f, rect: vec4f, radii: vec4f, sigma: f32) -> f32 {
          let half = rect.zw * 0.5;
          let c = p - rect.xy - half;
          let r = min(max(max(radii.x, radii.y), max(radii.z, radii.w)), min(half.x, half.y));
          let low = max(-half.y, c.y - 3 * sigma);
          let high = min(half.y, c.y + 3 * sigma);
          if (high <= low) { return 0.0; }
          let step_ = (high - low) / 16;
          var sum = 0.0;
          for (var i = 0; i < 16; i++) {
            let y = low + (f32(i) + 0.5) * step_;
            let into = max(abs(y) - half.y + r, 0.0);
            let w = half.x - r + sqrt(max(r * r - into * into, 0.0));
            let across = 0.5 * (erf((c.x + w) / (sigma * 1.414214)) - erf((c.x - w) / (sigma * 1.414214)));
            let d = (y - c.y) / sigma;
            sum += across * exp(-0.5 * d * d) / (sigma * 2.506628) * step_;
          }
          return sum;
        }

        @fragment fn fragment(in: Varying) -> @location(0) vec4f {
          let k = in.item;
          let p = in.local;
          let info = data[k + KIND];
          let more = data[k + MORE];
          let unit = more.z;
          let last = data[k + TARGET];
          let rect = data[k + RECT];
          let uv = data[k + UV];
          let kind = u32(info.x);
          var cover = 1.0;
          var color = vec4f(0);
          switch (kind) {
            case 0u: { cover = clamp(0.5 - rounded(p, rect, data[k + RADII], last.w) * unit, 0.0, 1.0); color = paint(k, p); }
            case 1u: { cover = clamp(0.5 - ellipse(p, rect) * unit, 0.0, 1.0); color = paint(k, p); }
            case 2u: { cover = outlineCoverage(p, u32(info.w), u32(more.x), unit, more.y > 0); color = paint(k, p); }
            // A line along the edge of a rounded rectangle or an ellipse, `uv.x` wide and moved in by `uv.y`.
            case 3u, 4u: {
              let edge = select(rounded(p, rect, data[k + RADII], last.w), ellipse(p, rect), kind == 4u) + uv.y;
              cover = clamp(0.5 - (abs(edge) - uv.x * 0.5) * unit, 0.0, 1.0) * min(uv.x * unit, 1.0);
              color = paint(k, p);
            }
            case 5u: {
              let d = strokeDistance(p, u32(info.w), u32(more.x), uv.x * 0.5);
              cover = clamp(0.5 - d * unit, 0.0, 1.0) * min(uv.x * unit, 1.0);
              color = paint(k, p);
            }
            case 6u: {
              cover = shadow(p, rect, data[k + RADII], uv.x);
              // Nothing shows through a material from its own shadow. `uv.zw` is where the shape itself is.
              if (more.y > 0) {
                cover *= clamp(0.5 + rounded(p, vec4f(uv.zw, rect.zw), data[k + RADII], last.w) * unit, 0.0, 1.0);
              }
              color = paint(k, p);
            }
            // Glyphs and symbols. Emoji keep their own colors.
            case 7u: {
              let t = textureSampleLevel(atlas, linear, mix(uv.xy, uv.zw, (p - rect.xy) / rect.zw), 0);
              if (more.y > 0) { color = t * data[k + COLOR].a; } else { cover = t.a; color = paint(k, p); }
            }
            // Images: `uv.xy` is how often the image repeats. With `uv.z` 1 its pixels stay visible.
            // With `uv.z` 0, `uv.w` says whether to show it as if nothing in it were transparent.
            case 8u: {
              var at = (p - rect.xy) / rect.zw * uv.xy;
              if (uv.x != 1 || uv.y != 1) { at = fract(at); }
              if (uv.z > 0) {
                let size = vec2f(textureDimensions(first));
                at = (floor(at * size) + 0.5) / size;
              }
              var t = textureSampleLevel(first, linear, at, 0);
              if (uv.z == 0 && uv.w > 0) { t.a = 1; }
              cover = clamp(0.5 - rounded(p, rect, vec4f(0), 0) * unit, 0.0, 1.0);
              if (more.y > 0) { cover *= t.a; color = paint(k, p); } else { color = t; }
            }
            default: {}
          }
          return color * (cover * clipCoverage(in.position.xy, info.z) * last.z);
        }
        """
