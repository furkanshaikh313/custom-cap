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


// Iris: a circle opening from the centre.
// Params: 0 progress, 1 softness, 2 aspect ratio (width / height).
@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let source = textureSample(input_texture, input_sampler, input.tex_coord);
    let progress = clamp(param(0u), 0.0, 1.0);
    let softness = max(param(1u), 0.0001);
    let aspect = max(param(2u), 0.0001);
    let scale = vec2f(aspect, 1.0);
    let distance_from_centre = length((input.tex_coord - 0.5) * scale);
    let max_radius = length(scale * 0.5);
    let radius = progress * (max_radius + softness);
    let alpha = 1.0 - smoothstep(radius - softness, radius, distance_from_centre);
    return vec4f(source.rgb, source.a * alpha);
}
