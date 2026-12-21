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


// Glitch: RGB split plus horizontal block displacement.
// Params: 0 amount (0..1), 1 seed.
fn hash(n: f32) -> f32 {
    return fract(sin(n * 12.9898) * 43758.5453);
}

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let amount = clamp(param(0u), 0.0, 1.0);
    let seed = param(1u);
    let row = floor(input.tex_coord.y * 24.0);
    let jitter = hash(row + seed * 7.13);
    let displace = select(0.0, (hash(row * 3.1 + seed) - 0.5) * 0.15 * amount, jitter > 0.55);
    let uv = vec2f(input.tex_coord.x + displace, input.tex_coord.y);
    let split = 0.025 * amount;
    let r = textureSample(input_texture, input_sampler, uv + vec2f(split, 0.0));
    let g = textureSample(input_texture, input_sampler, uv);
    let b = textureSample(input_texture, input_sampler, uv - vec2f(split, 0.0));
    return vec4f(r.r, g.g, b.b, max(max(r.a, g.a), b.a));
}
