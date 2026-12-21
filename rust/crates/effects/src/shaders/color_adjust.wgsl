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

// Colour adjustment. Params (all normalised by the editor):
// 0 brightness, 1 contrast, 2 saturation, 3 exposure, 4 temperature, 5 tint,
// 6 highlights, 7 shadows, 8 vignette  (-1..1)
// 9 sharpen, 10 fade, 11 grain        (0..1)
// 12 vibrance                          (-1..1)

fn srgb_to_linear(c: vec3f) -> vec3f {
    let low = c / 12.92;
    let high = pow((c + 0.055) / 1.055, vec3f(2.4));
    return select(high, low, c <= vec3f(0.04045));
}

fn linear_to_srgb(c: vec3f) -> vec3f {
    let v = max(c, vec3f(0.0));
    let low = v * 12.92;
    let high = 1.055 * pow(v, vec3f(1.0 / 2.4)) - 0.055;
    return select(high, low, v <= vec3f(0.0031308));
}

fn hash(p: vec2f) -> f32 {
    return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453);
}

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let uv = input.tex_coord;
    let texel = vec2f(1.0) / uniforms.resolution;
    let source = textureSample(input_texture, input_sampler, uv);
    // Sample neighbours unconditionally (uniform control flow for textureSample).
    let n = textureSample(input_texture, input_sampler, uv + vec2f(0.0, -texel.y)).rgb;
    let s = textureSample(input_texture, input_sampler, uv + vec2f(0.0, texel.y)).rgb;
    let e = textureSample(input_texture, input_sampler, uv + vec2f(texel.x, 0.0)).rgb;
    let w = textureSample(input_texture, input_sampler, uv + vec2f(-texel.x, 0.0)).rgb;

    let brightness = param(0u);
    let contrast = param(1u);
    let saturation = param(2u);
    let exposure = param(3u);
    let temperature = param(4u);
    let tint = param(5u);
    let highlights = param(6u);
    let shadows = param(7u);
    let vignette = param(8u);
    let sharpen = param(9u);
    let fade = param(10u);
    let grain = param(11u);
    let vibrance = param(12u);

    var rgb = source.rgb;

    // Sharpen (unsharp mask against a 4-tap blur).
    let blurred = (n + s + e + w) * 0.25;
    rgb = rgb + (rgb - blurred) * sharpen * 2.0;

    // Exposure / white balance in linear light.
    var lin = srgb_to_linear(clamp(rgb, vec3f(0.0), vec3f(1.0)));
    lin = lin * exp2(exposure * 2.0);
    lin = lin * vec3f(1.0 + temperature * 0.2, 1.0 - tint * 0.2, 1.0 - temperature * 0.2);
    rgb = linear_to_srgb(lin);

    // Tone.
    rgb = rgb + vec3f(brightness * 0.25);
    rgb = (rgb - 0.5) * (1.0 + contrast) + 0.5;
    let l = luma(rgb);
    rgb = rgb + vec3f(highlights * 0.25 * smoothstep(0.5, 1.0, l));
    rgb = rgb + vec3f(shadows * 0.25 * (1.0 - smoothstep(0.0, 0.5, l)));

    // Colour.
    let gray = vec3f(luma(rgb));
    rgb = mix(gray, rgb, 1.0 + saturation);
    let current_saturation = clamp(
        max(max(rgb.r, rgb.g), rgb.b) - min(min(rgb.r, rgb.g), rgb.b), 0.0, 1.0);
    rgb = mix(vec3f(luma(rgb)), rgb, 1.0 + vibrance * (1.0 - current_saturation));

    // Fade (lifted blacks, softened whites).
    rgb = mix(rgb, rgb * 0.75 + 0.15, fade);

    // Vignette (positive darkens edges, negative brightens them).
    let edge = smoothstep(0.35, 1.0, length(uv - 0.5) * 1.41421);
    rgb = rgb * (1.0 - edge * vignette);

    // Film grain.
    rgb = rgb + vec3f((hash(uv * uniforms.resolution) - 0.5) * grain * 0.2);

    return vec4f(clamp(rgb, vec3f(0.0), vec3f(1.0)), source.a);
}
