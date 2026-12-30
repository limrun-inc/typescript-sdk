#include <metal_stdlib>
#include <SwiftUI/SwiftUI_Metal.h>
using namespace metal;

[[ stitchable ]] float2 moved(float2 position, float2 by) { return position + by; }

[[ stitchable ]] half4 dimmed(float2 position, SwiftUI::Layer layer) {
    half4 color = layer.sample(position);
    return half4(color.rgb * 0.5, color.a);
}
