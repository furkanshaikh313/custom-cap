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


// Linear wipe: reveals the layer along a direction as progress goes 0 -> 1.
// Params: 0..1 direction (unit vector in UV space), 2 progress, 3 softness.
@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let source = textureSample(input_texture, input_sampler, input.tex_coord);
    let direction = vec2f(param(0u), param(1u));
    let progress = clamp(param(2u), 0.0, 1.0);
    let softness = max(param(3u), 0.0001);
    let t = dot(input.tex_coord - 0.5, direction) + 0.5;
    let edge = progress * (1.0 + softness);
    let alpha = 1.0 - smoothstep(edge - softness, edge, t);
    return vec4f(source.rgb, source.a * alpha);
}
