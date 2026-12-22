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

// The picture as it was before this effect's first pass.
@group(2) @binding(0) var original_texture: texture_2d<f32>;

// Glow: adds light (the input) on top of the original picture. Params: 0 strength.
@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let light = textureSampleLevel(input_texture, input_sampler, input.tex_coord, 0.0);
    let original = textureSampleLevel(original_texture, input_sampler, input.tex_coord, 0.0);
    let strength = uniforms.params[0].x;
    let light_alpha = clamp(light.a * strength, 0.0, 1.0);
    let alpha = original.a + light_alpha * (1.0 - original.a);
    let rgb = original.rgb * original.a + light.rgb * light.a * strength;
    return vec4f(clamp(rgb / max(alpha, 0.00001), vec3f(0.0), vec3f(1.0)), alpha);
}
