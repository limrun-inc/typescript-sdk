#include <metal_stdlib>
using namespace metal;

// These match the structs of the same names in World.swift.
struct Corner {
    float3 place;
    float3 normal;
    float4 color;
};

struct Thing {
    float4x4 model;
    float4 color;
    float glow;   // How much it shines by itself.
    float gloss;  // How sharply it reflects the sun.
    float trim;   // The share of its height with a bright band on top. More than 0 also marks its edges.
    float light;  // For the ground: less than 1 lies in shadow.
};

struct Surroundings {
    float4x4 camera;
    float3 eye;
    float3 sun;
    float4 screen;  // How far one sees to the side and up at distance 1, the height of the horizon, and the roll.
    float time;
    float hurt;
    float sight;
    float spare;
};

struct Point {
    float4 position [[position]];
    float3 place;
    float3 normal;
    float4 color;
    float3 spot;   // In the mesh, from -0.5 to 0.5.
    float3 size;
    float4 look;
};

constant float3 haze = float3(0.98, 0.78, 0.62);
constant float3 sand = float3(0.87, 0.55, 0.36);

// MARK: What everything shares

/// Whole numbers, because processors disagree about the last digits of `sin`.
float hash(float2 p) {
    uint n = uint(int(p.x)) * 374761393u + uint(int(p.y)) * 668265263u;
    n = (n ^ (n >> 13u)) * 1274126177u;
    return float((n ^ (n >> 16u)) & 65535u) / 65536.0;
}

float noise(float2 p) {
    float2 cell = floor(p), f = fract(p);
    f = f * f * (3 - 2 * f);
    float low = mix(hash(cell), hash(cell + float2(1, 0)), f.x);
    float high = mix(hash(cell + float2(0, 1)), hash(cell + float2(1, 1)), f.x);
    return mix(low, high, f.y);
}

/// The color of the air in a direction. Things far away fade into it.
float3 air(float3 direction, float3 sun) {
    float toSun = saturate(dot(direction, sun));
    return haze + float3(0.35, 0.22, 0.1) * pow(toSun, 6);
}

float4 finish(float3 color, float opacity, constant Surroundings &scene) {
    color = mix(color, float3(0.95, 0.1, 0.08), scene.hurt * 0.5);
    return float4(saturate(color) * opacity, opacity);
}

float3 faded(float3 color, float3 place, constant Surroundings &scene) {
    float3 way = place - scene.eye;
    float share = smoothstep(0.08, 1.0, length(way) / scene.sight);
    return mix(color, air(normalize(way), scene.sun), share);
}

// MARK: Things

vertex Point thing(
    uint corner [[vertex_id]], uint index [[instance_id]], const device Corner *corners [[buffer(0)]],
    const device Thing *things [[buffer(1)]], constant Surroundings &scene [[buffer(2)]])
{
    Corner c = corners[corner];
    Thing t = things[index];
    float4 place = t.model * float4(c.place, 1);
    float3 size = float3(length(t.model[0].xyz), length(t.model[1].xyz), length(t.model[2].xyz));
    float3 normal = (t.model * float4(c.normal / max(size * size, 0.0001), 0)).xyz;

    Point out;
    out.position = scene.camera * place;
    out.place = place.xyz;
    out.normal = normal;
    out.color = c.color * t.color;
    out.spot = c.place;
    out.size = size;
    out.look = float4(t.glow, t.gloss, t.trim, t.light);
    return out;
}

fragment float4 solid(Point in [[stage_in]], constant Surroundings &scene [[buffer(2)]]) {
    float3 view = normalize(scene.eye - in.place);
    float3 normal = normalize(in.normal);
    if (dot(normal, view) < 0) normal = -normal;
    float3 color = in.color.rgb;

    if (in.look.z > 0) {
        // A bright band on top and thin lines along the edges.
        float3 rest = (0.5 - abs(in.spot)) * in.size;
        float edge = min(max(rest.x, rest.y), min(max(rest.y, rest.z), max(rest.x, rest.z)));
        float soft = fwidth(edge) + 0.001;
        float line = 1 - smoothstep(0.05, 0.05 + soft * 1.5, edge);
        color = in.spot.y > 0.5 - in.look.z ? float3(1.0, 0.62, 0.28) : color * (0.9 + 0.2 * noise(in.place.xy * 1.7));
        color = mix(color, float3(1.0, 0.82, 0.6), line * 0.75);
    }

    float sunlight = saturate(dot(normal, scene.sun));
    float3 fill = mix(float3(0.62, 0.42, 0.36), float3(0.62, 0.72, 0.95), normal.y * 0.5 + 0.5);
    float3 lit = color * (fill + float3(1.25, 1.0, 0.72) * sunlight);
    float3 middle = normalize(view + scene.sun);
    lit += pow(saturate(dot(normal, middle)), 48) * in.look.y * float3(1, 0.9, 0.75);
    // Edges that turn away catch the sky.
    float rim = pow(1 - saturate(dot(normal, view)), 3);
    lit += rim * in.look.y * float3(0.35, 0.45, 0.6);
    lit = mix(lit, color * 1.25, in.look.x);
    return finish(faded(lit, in.place, scene), in.color.a, scene);
}

/// Canyon walls: layers of stone that are not quite level.
fragment float4 rock(Point in [[stage_in]], constant Surroundings &scene [[buffer(2)]]) {
    float3 view = normalize(scene.eye - in.place);
    float3 normal = normalize(in.normal);
    if (dot(normal, view) < 0) normal = -normal;
    float height = in.place.y + noise(in.place.xz * 0.35) * 1.2;
    float layer = noise(float2(height * 1.6, 3)) * 0.65 + noise(float2(height * 5, 9)) * 0.35;
    float3 color = mix(float3(0.62, 0.25, 0.17), float3(0.93, 0.56, 0.36), smoothstep(0.25, 0.75, layer));
    color *= in.color.rgb;
    if (normal.y > 0.7) color = mix(color, sand, 0.6);

    float sunlight = saturate(dot(normal, scene.sun));
    float3 fill = mix(float3(0.6, 0.4, 0.34), float3(0.56, 0.62, 0.82), normal.y * 0.5 + 0.5);
    // It is darker where a wall meets the ground.
    float corner = 0.6 + 0.4 * smoothstep(0.0, 2.5, in.place.y);
    float3 lit = color * (fill * corner + float3(1.3, 1.0, 0.7) * sunlight);
    return finish(faded(lit, in.place, scene), 1, scene);
}

fragment float4 ground(Point in [[stage_in]], constant Surroundings &scene [[buffer(2)]]) {
    float2 p = in.place.xz;
    float away = length(in.place - scene.eye);
    // Ripples would flicker where they get smaller than a pixel.
    float calm = 1 - smoothstep(15.0, 60.0, away);
    float ripple = sin(p.y * 5 + noise(p * 0.7) * 7) * 0.5 + 0.5;
    float3 color = sand * (0.93 + 0.1 * noise(p * 0.25));
    color *= 1 - 0.07 * ripple * calm;
    // Wide bands show how fast it goes, and two lines where one can fly.
    float band = abs(fract(p.y / 9) - 0.5) * 9;
    float blur = fwidth(p.y) + 0.02;
    color *= 1 - 0.06 * smoothstep(2.25 - blur, 2.25 + blur, band);
    float side = abs(abs(p.x) - 7.5);
    float soft = fwidth(p.x) + 0.01;
    float dash = smoothstep(1.2 - blur, 1.2 + blur, abs(fract(p.y / 4.5) - 0.5) * 4.5);
    float line = (1 - smoothstep(0.1, 0.1 + soft, side)) * dash;
    color = mix(color, float3(1, 0.93, 0.82), line * 0.8);
    float3 lit = color * mix(float3(0.5, 0.46, 0.6), float3(1.12, 1.06, 1.0), in.look.w);
    return finish(faded(lit, in.place, scene), 1, scene);
}

/// Fire and sparks add light to what is behind them.
fragment float4 flame(Point in [[stage_in]], constant Surroundings &scene [[buffer(2)]]) {
    return float4(in.color.rgb * in.color.a, 0);
}

// MARK: The sky

struct SkyPoint {
    float4 position [[position]];
    float2 at;
};

vertex SkyPoint skyCorner(uint corner [[vertex_id]]) {
    // One triangle that is larger than the screen.
    float2 corners[3] = {float2(-1, -1), float2(3, -1), float2(-1, 3)};
    SkyPoint out;
    out.position = float4(corners[corner], 1, 1);
    out.at = corners[corner];
    return out;
}

/// How high the mesas of one row reach in a direction.
float mesa(float across, float row) {
    float wide = smoothstep(0.42, 0.5, noise(float2(across * 2.4, row * 7)));
    float tall = smoothstep(0.55, 0.6, noise(float2(across * 5.1, row * 13)));
    return 0.018 + 0.075 * wide + 0.05 * wide * tall + 0.006 * noise(float2(across * 40, row));
}

fragment float4 sky(SkyPoint in [[stage_in]], constant Surroundings &scene [[buffer(2)]]) {
    float2 seen = float2(in.at.x * scene.screen.x, (in.at.y - scene.screen.z) * scene.screen.y);
    float turn = scene.screen.w;
    seen = float2(seen.x * cos(turn) - seen.y * sin(turn), seen.x * sin(turn) + seen.y * cos(turn));
    float3 direction = normalize(float3(seen, 1));
    float height = max(direction.y, 0.0);
    float3 color = mix(air(direction, scene.sun), float3(0.42, 0.62, 0.86), smoothstep(0.02, 0.38, height));
    color = mix(color, float3(0.16, 0.34, 0.68), smoothstep(0.3, 0.8, height));

    // Thin clouds, stretched along the horizon.
    float2 cloud = float2(seen.x * 1.6, seen.y * 7) + float2(scene.eye.x * 0.01, 0);
    float cover = noise(cloud * 1.5) * 0.6 + noise(cloud * 4) * 0.3 + noise(cloud * 9) * 0.1;
    color = mix(color, float3(1.0, 0.92, 0.84), smoothstep(0.55, 0.85, cover) * 0.55 * smoothstep(0.05, 0.3, height));

    float toSun = dot(direction, scene.sun);
    color += float3(1.0, 0.75, 0.45) * pow(saturate(toSun), 60) * 0.45;
    color = mix(color, float3(1.0, 0.97, 0.88), smoothstep(0.9972, 0.9978, toSun));

    for (int row = 0; row < 2; row++) {
        float across = seen.x + scene.eye.x * (0.006 + 0.006 * row) + 11;
        float top = mesa(across * (1.0 + 0.5 * row), row + 1) * (1.0 - 0.35 * row);
        float soft = fwidth(seen.y);
        float inside = 1 - smoothstep(top - soft, top + soft, seen.y);
        float3 stone = row == 0 ? float3(0.86, 0.6, 0.55) : float3(0.8, 0.47, 0.38);
        color = mix(color, mix(stone, haze, 0.45), inside);
    }
    return finish(color, 1, scene);
}
