#include <metal_stdlib>
using namespace metal;

[[ stitchable ]] half4 swapped(float2 position, half4 color, float amount) {
    return half4(0, 0, color.r * amount, color.a);
}
