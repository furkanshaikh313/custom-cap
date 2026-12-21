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

// Chroma key. Params:
// 0..2 key colour (sRGB, 0..1), 3 intensity (0..1), 4 shadow (0..1),
// 5 edge feather (0..1), 6 spill suppression (0..1), 7 clean up edge (0..1).

fn to_cbcr(rgb: vec3f) -> vec2f {
    let cb = -0.168736 * rgb.r - 0.331264 * rgb.g + 0.5 * rgb.b;
    let cr = 0.5 * rgb.r - 0.418688 * rgb.g - 0.081312 * rgb.b;
    return vec2f(cb, cr);
}

fn from_ycbcr(y: f32, cbcr: vec2f) -> vec3f {
    return vec3f(
        y + 1.402 * cbcr.y,
        y - 0.344136 * cbcr.x - 0.714136 * cbcr.y,
        y + 1.772 * cbcr.x,
    );
}

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let source = textureSample(input_texture, input_sampler, input.tex_coord);
    let key = vec3f(param(0u), param(1u), param(2u));
    let intensity = param(3u);
    let shadow = param(4u);
    let feather = param(5u);
    let spill = param(6u);
    let cleanup = param(7u);

    if (intensity <= 0.0 || source.a <= 0.0) {
        return source;
    }

    let rgb = source.rgb;
    let pixel_cbcr = to_cbcr(rgb);
    let key_cbcr = to_cbcr(key);
    let distance_to_key = distance(pixel_cbcr, key_cbcr);

    // Pixels within `threshold` of the key in the chroma plane become transparent;
    // `softness` widens the transition band for smoother edges.
    let threshold = intensity * 0.35;
    let softness = max(feather * 0.25, 0.002);
    var keep = smoothstep(threshold, threshold + softness, distance_to_key);
    // Clean up edge: choke the semi-transparent fringe left around the subject.
    let choke = cleanup * 0.8;
    keep = clamp((keep - choke) / max(1.0 - choke, 0.0001), 0.0, 1.0);

    // Shadow: keep darkened parts of the backdrop as semi-transparent black.
    let key_luma = max(luma(key), 0.01);
    let darkening = clamp((key_luma - luma(rgb)) / key_luma, 0.0, 1.0);
    let shadow_alpha = (1.0 - keep) * darkening * shadow;

    // Spill suppression: remove the key's chroma direction from what remains.
    var out_rgb = rgb;
    let key_dir_length = length(key_cbcr);
    if (spill > 0.0 && key_dir_length > 0.0001) {
        let key_dir = key_cbcr / key_dir_length;
        let along = max(dot(pixel_cbcr, key_dir), 0.0);
        let cleaned = pixel_cbcr - key_dir * along * spill;
        out_rgb = clamp(from_ycbcr(luma(rgb), cleaned), vec3f(0.0), vec3f(1.0));
    }

    let alpha = keep + shadow_alpha;
    let color = select(out_rgb, out_rgb * keep / max(alpha, 0.0001), alpha > 0.0);
    return vec4f(color, source.a * clamp(alpha, 0.0, 1.0));
}
