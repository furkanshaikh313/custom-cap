struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) tex_coord: vec2f,
}

struct EffectUniforms {
    resolution: vec2f,
    direction: vec2f,
    scalars: vec4f,
    params: array<vec4f, 3686>,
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

// 3D LUT. Params: 0 intensity (0..1), 1 skin-tone protection (0..1),
// 2.. a 17 x 17 x 17 table of RGB triples, red varying fastest (.cube order).

const N: u32 = 17u;

fn table(r: u32, g: u32, b: u32) -> vec3f {
    let base = 2u + ((b * N + g) * N + r) * 3u;
    return vec3f(param(base), param(base + 1u), param(base + 2u));
}

fn sample_lut(c: vec3f) -> vec3f {
    let p = clamp(c, vec3f(0.0), vec3f(1.0)) * f32(N - 1u);
    let i = min(vec3u(floor(p)), vec3u(N - 2u));
    let f = p - vec3f(i);
    let c000 = table(i.x, i.y, i.z);
    let c100 = table(i.x + 1u, i.y, i.z);
    let c010 = table(i.x, i.y + 1u, i.z);
    let c110 = table(i.x + 1u, i.y + 1u, i.z);
    let c001 = table(i.x, i.y, i.z + 1u);
    let c101 = table(i.x + 1u, i.y, i.z + 1u);
    let c011 = table(i.x, i.y + 1u, i.z + 1u);
    let c111 = table(i.x + 1u, i.y + 1u, i.z + 1u);
    let x0 = mix(mix(c000, c100, f.x), mix(c010, c110, f.x), f.y);
    let x1 = mix(mix(c001, c101, f.x), mix(c011, c111, f.x), f.y);
    return mix(x0, x1, f.z);
}

// How skin-like a colour is: warm hue, moderate saturation (YCbCr skin cluster).
fn skin_weight(c: vec3f) -> f32 {
    let cb = -0.168736 * c.r - 0.331264 * c.g + 0.5 * c.b;
    let cr = 0.5 * c.r - 0.418688 * c.g - 0.081312 * c.b;
    let d = length(vec2f(cb + 0.08, cr - 0.11) / vec2f(0.08, 0.07));
    return 1.0 - smoothstep(0.6, 1.2, d);
}

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let source = textureSample(input_texture, input_sampler, input.tex_coord);
    let intensity = clamp(param(0u), 0.0, 1.0);
    let protect = clamp(param(1u), 0.0, 1.0);
    let graded = sample_lut(source.rgb);
    let amount = intensity * (1.0 - protect * skin_weight(source.rgb) * 0.8);
    return vec4f(mix(source.rgb, graded, amount), source.a);
}
