/// What all our shaders share: how an item is laid out in memory, outlines and paint. `Item` in ItemList.swift writes
/// the same layout.
let commonShader = """
    @group(0) @binding(0) var<storage, read> data: array<vec4f>;
    @group(0) @binding(1) var linear: sampler;
    @group(0) @binding(2) var atlas: texture_2d<f32>;
    @group(0) @binding(3) var first: texture_2d<f32>;
    @group(0) @binding(4) var second: texture_2d<f32>;

    struct Varying {
      @builtin(position) position: vec4f,
      @location(0) local: vec2f,
      @location(1) @interpolate(flat) item: u32,
    }

    // Offsets into an item.
    const MATRIX = 0u; const MOVE = 1u; const RECT = 2u; const RADII = 3u; const COLOR = 4u; const P0 = 5u;
    const P1 = 6u; const UV = 7u; const KIND = 8u; const MORE = 9u; const TARGET = 10u; const ITEM_SIZE = 11u;

    @vertex fn vertex(@builtin(vertex_index) corner: u32, @builtin(instance_index) index: u32) -> Varying {
      let k = index * ITEM_SIZE;
      let rect = data[k + RECT];
      let grow = data[k + MORE].w;
      let share = vec2f(f32(corner & 1u), f32(corner >> 1u));
      let local = rect.xy - grow + share * (rect.zw + 2 * grow);
      let m = data[k + MATRIX];
      let n = data[k + MOVE];
      let w = dot(n.zw, local) + 1;
      let at = vec2f(dot(m.xz, local) + n.x, dot(m.yw, local) + n.y) / data[k + TARGET].xy * 2;
      var out: Varying;
      out.position = vec4f(at.x - w, w - at.y, 0, w);
      out.local = local;
      out.item = k;
      return out;
    }

    // Distance to a rectangle with rounded corners, negative inside. Smooth corners start to bend before a circle would,
    // as far as the sides leave room: see Specs/Drawing/Corners.md.
    fn rounded(p: vec2f, rect: vec4f, radii: vec4f, smoothness: f32) -> f32 {
      let half = rect.zw * 0.5;
      let c = p - rect.xy - half;
      let top = select(radii.x, radii.y, c.x > 0);
      let bottom = select(radii.w, radii.z, c.x > 0);
      let room = min(half.x, half.y);
      let r = min(select(top, bottom, c.y > 0), room);
      // How far the bend reaches along both sides, and how round it is there.
      var reach = vec2f(max(r, 1e-4));
      var power = vec2f(2);
      if (smoothness > 0 && r > 0) {
        let free = max(half.x, half.y);
        let short = min(1.528665 * r, room);
        // Ends of capsules bend early only along the long side.
        let share = clamp((short / r - 1) / 0.528665, 0.0, 1.0);
        let stretch = clamp((free / r - 1) / 0.15, 0.0, 1.0);
        let long = min(r * mix(1 + 0.15 * stretch, 1.528665, share), free);
        // The exponent that makes the bend pass through the same middle as a circle.
        let even = 0.693147 / -log(1 - 0.292893 * r / short);
        let along = mix(mix(2.0, 2.8, stretch), even, share);
        let across = mix(mix(2.0, 1.8, stretch), even, share);
        reach = select(vec2f(short, long), vec2f(long, short), half.x > half.y);
        power = select(vec2f(across, along), vec2f(along, across), half.x > half.y);
      }
      let q = abs(c) - half + reach;
      if (q.x <= 0 || q.y <= 0 || r <= 0) { return max(q.x - reach.x, q.y - reach.y); }
      if (all(power == vec2f(2)) && reach.x == reach.y) { return length(q) - r; }
      // How much larger the corner would have to be to pass through the point.
      let u = max(q / reach, vec2f(1e-4));
      let mean = (power.x + power.y) * 0.5;
      var s = pow(pow(u.x, mean) + pow(u.y, mean), 1 / mean);
      var part = pow(u / s, power);
      for (var i = 0; i < 2; i++) {
        s *= 1 + (part.x + part.y - 1) / dot(part, power);
        part = pow(u / s, power);
      }
      let slope = power * part / u * s / dot(part, power) / reach;
      return (s - 1) / max(length(slope), 1e-4);
    }

    fn ellipse(p: vec2f, rect: vec4f) -> f32 {
      let half = max(rect.zw * 0.5, vec2f(1e-4));
      let c = p - rect.xy - half;
      if (abs(half.x - half.y) < 0.01) { return length(c) - half.x; }
      let f = length(c / half);
      return (f - 1) * f / max(length(c / (half * half)), 1e-5);
    }

    // The integral of clamp(u, 0, 1).
    fn ramp(u: f32) -> f32 {
      let v = clamp(u, 0.0, 1.0);
      return v * v * 0.5 + max(u - 1, 0.0);
    }

    // The exact share of a pixel that an outline covers, by adding up the area to the right of every line.
    fn outlineCoverage(p: vec2f, start: u32, count: u32, unit: f32, evenOdd: bool) -> f32 {
      var sum = 0.0;
      for (var i = 0u; i < count; i++) {
        let line = data[start + i];
        var a = (line.xy - p) * unit;
        var b = (line.zw - p) * unit;
        if (min(a.y, b.y) >= 0.5 || max(a.y, b.y) <= -0.5 || min(a.x, b.x) >= 0.5) { continue; }
        let rise = b.y - a.y;
        if (abs(rise) < 1e-6) { continue; }
        let y0 = clamp(a.y, -0.5, 0.5);
        let y1 = clamp(b.y, -0.5, 0.5);
        let x0 = a.x + (b.x - a.x) * (y0 - a.y) / rise;
        let x1 = a.x + (b.x - a.x) * (y1 - a.y) / rise;
        let u0 = 0.5 - x0;
        let u1 = 0.5 - x1;
        if (abs(u1 - u0) < 1e-4) { sum += (y1 - y0) * clamp((u0 + u1) * 0.5, 0.0, 1.0); }
        else { sum += (y1 - y0) * (ramp(u1) - ramp(u0)) / (u1 - u0); }
      }
      let area = abs(sum);
      if (evenOdd) { return 1 - abs(area - 2 * floor(area * 0.5) - 1); }
      return min(area, 1.0);
    }

    // Distance to the edge of what fills the gap between two parts that meet at a corner: 3 round, 4 a sharp tip,
    // 5 cut off. `p` is seen from the corner, `u` and `v` are the directions of the two parts.
    fn cornerDistance(p: vec2f, u: vec2f, v: vec2f, kind: f32, half: f32) -> f32 {
      if (kind == 3) { return length(p) - half; }
      if (kind == 4) { return max(abs(p.x * u.y - p.y * u.x), abs(p.x * v.y - p.y * v.x)) - half; }
      return dot(p, normalize(u - v)) - half * length(u + v) * 0.5;
    }

    // Distance to the edge of a line drawn along an outline. Each part has two entries: its ends, and how each end
    // looks: 0 cut off, 1 round, 2 square, or how it meets the next part, which `cornerDistance` knows. An angle for
    // each end follows: the direction of the next part, or the one to cut across.
    fn strokeDistance(p: vec2f, start: u32, count: u32, half: f32) -> f32 {
      var best = 1e6;
      for (var i = 0u; i < count; i++) {
        let line = data[start + 2 * i];
        let ends = data[start + 2 * i + 1];
        let along = line.zw - line.xy;
        let size = max(length(along), 1e-6);
        // A part without a length, as between two round corners that touch, is a dot.
        let u = select(vec2f(1, 0), along / size, size > 1e-6);
        let q = p - line.xy;
        let r = p - line.zw;
        let x = dot(q, u);
        let y = abs(q.x * u.y - q.y * u.x);
        let wayIn = vec2f(cos(ends.z), sin(ends.z));
        let wayOut = vec2f(cos(ends.w), sin(ends.w));
        var d: f32;
        if (x < 0 && ends.x >= 3) {
          // The rest belongs to the part before. A whole disc would stick out of the end of a curve.
          if (dot(q, wayIn) < 0) { continue; }
          d = cornerDistance(q, wayIn, u, ends.x, half);
        } else if (x > size && ends.y >= 3) {
          if (dot(r, wayOut) > 0) { continue; }
          d = cornerDistance(r, u, wayOut, ends.y, half);
        } else if (x < 0 && ends.x == 1) { d = length(q) - half; }
        else if (x > size && ends.y == 1) { d = length(r) - half; }
        else {
          let before = select(-1e6, -dot(q, wayIn) - select(0.0, half, ends.x == 2), ends.x == 0 || ends.x == 2);
          let after = select(-1e6, dot(r, wayOut) - select(0.0, half, ends.y == 2), ends.y == 0 || ends.y == 2);
          let q2 = vec2f(max(before, after), y - half);
          d = length(max(q2, vec2f(0))) + min(max(q2.x, q2.y), 0.0);
        }
        best = min(best, d);
      }
      return best;
    }

    // Clips are linked from the innermost out. Each has its own matrix from the target to its coordinates.
    fn clipCoverage(at: vec2f, first_: f32) -> f32 {
      var k = first_;
      var cover = 1.0;
      for (var i = 0; i < 12 && k > 0; i++) {
        let c = u32(k);
        let m = data[c];
        let n = data[c + 1];
        let w = dot(n.zw, at) + 1;
        let p = vec2f(dot(m.xz, at) + n.x, dot(m.yw, at) + n.y) / w;
        let info = data[c + 4];
        let more = data[c + 5];
        if (info.y == 2) {
          cover *= outlineCoverage(p, u32(info.z), u32(info.w), more.x, more.y > 0);
        } else {
          let d = select(rounded(p, data[c + 2], data[c + 3], more.y), ellipse(p, data[c + 2]), info.y == 1);
          cover *= clamp(0.5 - d * more.x, 0.0, 1.0);
        }
        k = info.x;
      }
      return cover;
    }

    fn stop(start: u32, count: u32, t: f32) -> vec4f {
      var last = data[start];
      var at = data[start + 1].x;
      if (t <= at) { return last; }
      for (var i = 1u; i < count; i++) {
        let next = data[start + 2 * i];
        let end = data[start + 2 * i + 1].x;
        if (t <= end) { return mix(last, next, clamp((t - at) / max(end - at, 1e-6), 0.0, 1.0)); }
        last = next;
        at = end;
      }
      return last;
    }

    // The color of an item at a point, with alpha multiplied in.
    fn paint(k: u32, p: vec2f) -> vec4f {
      let kind = u32(data[k + KIND].y);
      var c = data[k + COLOR];
      if (kind > 0) {
        let a = data[k + P0];
        let b = data[k + P1];
        let start = u32(b.z);
        let count = u32(b.w);
        var t = 0.0;
        if (kind == 1) { let d = a.zw - a.xy; t = dot(p - a.xy, d) / max(dot(d, d), 1e-6); }
        if (kind == 2) { t = (length((p - a.xy) / b.xy) - a.z) / max(a.w - a.z, 1e-6); }
        if (kind == 3) {
          let d = p - a.xy;
          let turn = atan2(d.y, d.x) - a.z;
          t = (turn - floor(turn / 6.2831853) * 6.2831853) / max(a.w - a.z, 1e-6);
        }
        if (kind == 4) {
          let rect = data[k + RECT];
          let columns = u32(b.x);
          let rows = count / columns;
          let at = clamp((p - rect.xy) / rect.zw, vec2f(0), vec2f(1)) * vec2f(f32(columns - 1), f32(rows - 1));
          let cell = min(vec2u(at), vec2u(columns - 2, rows - 2));
          var f = at - vec2f(cell);
          f = f * f * (3 - 2 * f);
          let i = start + 2 * (cell.y * columns + cell.x);
          c = mix(mix(data[i], data[i + 2], f.x), mix(data[i + 2 * columns], data[i + 2 * columns + 2], f.x), f.y);
        } else {
          c = stop(start, count, t);
        }
      }
      return vec4f(c.rgb * c.a, c.a);
    }

    fn luminance(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
    """
