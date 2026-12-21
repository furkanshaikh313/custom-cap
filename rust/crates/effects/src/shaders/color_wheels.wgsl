struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) tex_coord: vec2f,
}

struct EffectUniforms {
    resolution: vec2f,
    direction: vec2f,
    scalars: vec4f,
    params: array<vec4f, 4>,
}

@group(0) @binding(0) var input_texture: texture_2d<f32>;
@group(0) @binding(1) var input_sampler: sampler;
@group(1) @binding(0) var<uniform> uniforms: EffectUniforms;

// Packed parameter i (order is defined by the shader table in pipeline.rs).
fn param(i: u32) -> f32 {
    return uniforms.params[i / 4u][i % 4u];
}

fn luma(rgb: vec3f) -> f32 {
    return dot(rgb, vec3f(0.2126, 0.7152, 0.0722));
}

// Colour wheels. Params: 0..2 shadows (lift), 3..5 midtones (gamma), 6..8 highlights (gain),
// 9..11 offset; each RGB in -1..1. 12 intensity (0..1).

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let source = textureSample(input_texture, input_sampler, input.tex_coord);
    let lift = vec3f(param(0u), param(1u), param(2u)) * 0.25;
    let gamma = vec3f(param(3u), param(4u), param(5u));
    let gain = vec3f(param(6u), param(7u), param(8u)) * 0.5;
    let offset = vec3f(param(9u), param(10u), param(11u)) * 0.2;
    let intensity = clamp(param(12u), 0.0, 1.0);

    let x = clamp(source.rgb, vec3f(0.0), vec3f(1.0));
    var rgb = x * (1.0 + gain) + lift * (1.0 - x);
    rgb = pow(max(rgb, vec3f(0.0)), exp2(-gamma));
    rgb = rgb + offset;
    return vec4f(clamp(mix(x, rgb, intensity), vec3f(0.0), vec3f(1.0)), source.a);
}
