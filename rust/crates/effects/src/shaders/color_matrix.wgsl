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

// Filter look: 3x4 colour matrix applied in sRGB, blended by strength.
// Params: 0..3 row r, 4..7 row g, 8..11 row b (rgb weights + offset), 12 strength (0..1).

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let source = textureSample(input_texture, input_sampler, input.tex_coord);
    let c = vec4f(source.rgb, 1.0);
    let row_r = uniforms.params[0];
    let row_g = uniforms.params[1];
    let row_b = uniforms.params[2];
    let graded = vec3f(dot(row_r, c), dot(row_g, c), dot(row_b, c));
    let strength = param(12u);
    let rgb = mix(source.rgb, graded, strength);
    return vec4f(clamp(rgb, vec3f(0.0), vec3f(1.0)), source.a);
}
