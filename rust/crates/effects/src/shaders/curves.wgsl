struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) tex_coord: vec2f,
}

struct EffectUniforms {
    resolution: vec2f,
    direction: vec2f,
    scalars: vec4f,
    params: array<vec4f, 15>,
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

// Curves: four 15-sample curves (luma, red, green, blue) at x = i / 14.
// The editor turns the user's control points into these samples.

fn curve(channel: u32, x: f32) -> f32 {
    let t = clamp(x, 0.0, 1.0) * 14.0;
    let i = min(u32(floor(t)), 13u);
    let f = t - f32(i);
    let a = param(channel * 15u + i);
    let b = param(channel * 15u + i + 1u);
    return mix(a, b, f);
}

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let source = textureSample(input_texture, input_sampler, input.tex_coord);
    var rgb = clamp(source.rgb, vec3f(0.0), vec3f(1.0));
    // Luma curve: scale the colour by how much the curve moves its brightness.
    let y = luma(rgb);
    let mapped = curve(0u, y);
    rgb = select(vec3f(mapped), rgb * (mapped / y), y > 0.001);
    rgb = clamp(rgb, vec3f(0.0), vec3f(1.0));
    rgb = vec3f(curve(1u, rgb.r), curve(2u, rgb.g), curve(3u, rgb.b));
    return vec4f(clamp(rgb, vec3f(0.0), vec3f(1.0)), source.a);
}
