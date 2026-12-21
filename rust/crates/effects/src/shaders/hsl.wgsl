struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) tex_coord: vec2f,
}

struct EffectUniforms {
    resolution: vec2f,
    direction: vec2f,
    scalars: vec4f,
    params: array<vec4f, 6>,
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

// HSL: per-colour hue shift, saturation and lightness for 8 colour bands
// (red, orange, yellow, green, cyan, blue, purple, magenta).
// Params: band i at 3i..3i+2 = hue shift (-1..1 = -30..30 degrees), saturation (-1..1), lightness (-1..1).

fn rgb_to_hsl(c: vec3f) -> vec3f {
    let maxc = max(max(c.r, c.g), c.b);
    let minc = min(min(c.r, c.g), c.b);
    let l = (maxc + minc) * 0.5;
    let d = maxc - minc;
    if (d < 0.00001) {
        return vec3f(0.0, 0.0, l);
    }
    let s = d / (1.0 - abs(2.0 * l - 1.0) + 0.00001);
    var h = 0.0;
    if (maxc == c.r) {
        h = (c.g - c.b) / d;
        if (h < 0.0) { h = h + 6.0; }
    } else if (maxc == c.g) {
        h = (c.b - c.r) / d + 2.0;
    } else {
        h = (c.r - c.g) / d + 4.0;
    }
    return vec3f(h / 6.0, clamp(s, 0.0, 1.0), l);
}

fn hue_to_rgb(h: f32) -> vec3f {
    let r = abs(h * 6.0 - 3.0) - 1.0;
    let g = 2.0 - abs(h * 6.0 - 2.0);
    let b = 2.0 - abs(h * 6.0 - 4.0);
    return clamp(vec3f(r, g, b), vec3f(0.0), vec3f(1.0));
}

fn hsl_to_rgb(hsl: vec3f) -> vec3f {
    let c = (1.0 - abs(2.0 * hsl.z - 1.0)) * hsl.y;
    return (hue_to_rgb(fract(hsl.x)) - 0.5) * c + hsl.z;
}

// Centre hue of each band, as a fraction of the colour wheel.
fn band_centre(i: u32) -> f32 {
    switch i {
        case 0u: { return 0.0; }
        case 1u: { return 30.0 / 360.0; }
        case 2u: { return 60.0 / 360.0; }
        case 3u: { return 120.0 / 360.0; }
        case 4u: { return 180.0 / 360.0; }
        case 5u: { return 225.0 / 360.0; }
        case 6u: { return 270.0 / 360.0; }
        default: { return 315.0 / 360.0; }
    }
}

fn hue_distance(a: f32, b: f32) -> f32 {
    let d = abs(a - b);
    return min(d, 1.0 - d);
}

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let source = textureSample(input_texture, input_sampler, input.tex_coord);
    var hsl = rgb_to_hsl(clamp(source.rgb, vec3f(0.0), vec3f(1.0)));

    var hue_shift = 0.0;
    var sat_shift = 0.0;
    var light_shift = 0.0;
    var total = 0.0;
    for (var i = 0u; i < 8u; i = i + 1u) {
        // Smooth weight that falls to zero halfway to the neighbouring bands.
        let w = 1.0 - smoothstep(0.0, 50.0 / 360.0, hue_distance(hsl.x, band_centre(i)));
        hue_shift = hue_shift + w * param(i * 3u);
        sat_shift = sat_shift + w * param(i * 3u + 1u);
        light_shift = light_shift + w * param(i * 3u + 2u);
        total = total + w;
    }
    let norm = max(total, 1.0);
    // Grey pixels have no hue, so fade the effect out as saturation drops.
    let colourful = smoothstep(0.02, 0.2, hsl.y);
    hsl.x = hsl.x + hue_shift / norm * (30.0 / 360.0) * colourful;
    hsl.y = clamp(hsl.y * (1.0 + sat_shift / norm * colourful), 0.0, 1.0);
    hsl.z = clamp(hsl.z + light_shift / norm * 0.25 * colourful * hsl.y, 0.0, 1.0);
    return vec4f(hsl_to_rgb(hsl), source.a);
}
