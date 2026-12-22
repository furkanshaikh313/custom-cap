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

// Params: 0 mode, 1 edge, 2..3 layer centre (px), 4..5 layer size (px),
// 6 layer rotation (radians), 7 samples per axis, 8..11 a, 12..15 b.
fn mode() -> i32 { return i32(uniforms.params[0].x); }
fn center() -> vec2f { return uniforms.params[0].zw; }
fn size() -> vec2f { return max(uniforms.params[1].xy, vec2f(1.0)); }
fn rotation() -> f32 { return uniforms.params[1].z; }
fn arg_a() -> vec4f { return uniforms.params[2]; }
fn arg_b() -> vec4f { return uniforms.params[3]; }

const TAU: f32 = 6.2831853;

fn turn(p: vec2f, angle: f32) -> vec2f {
    let c = cos(angle);
    let s = sin(angle);
    return vec2f(p.x * c - p.y * s, p.x * s + p.y * c);
}

// Reads the picture at a pixel. Past the edge it is mirrored when the picture
// fills the frame (edge = 1) and empty otherwise.
fn read(pixel: vec2f) -> vec4f {
    var uv = pixel / uniforms.resolution;
    if (uniforms.params[0].y > 0.5) {
        uv = vec2f(1.0) - abs(vec2f(1.0) - (uv - 2.0 * floor(uv * 0.5)));
    } else if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        return vec4f(0.0);
    }
    return textureSampleLevel(input_texture, input_sampler, uv, 0.0);
}

// Colours are stored without their alpha multiplied in, so averages must be
// weighted by it or transparent areas darken the result.
fn weigh(color: vec4f) -> vec4f {
    return vec4f(color.rgb * color.a, color.a);
}

fn unweigh(total: vec4f) -> vec4f {
    return vec4f(total.rgb / max(total.a, 0.00001), total.a);
}

// Stylise: effects that redraw the picture. Modes are listed in stylise.ts.

fn luma(rgb: vec3f) -> f32 {
    return dot(rgb, vec3f(0.2126, 0.7152, 0.0722));
}

fn hash3(p: vec3f) -> f32 {
    var q = fract(p * vec3f(0.1031, 0.1030, 0.0973));
    q = q + dot(q, q.yzx + vec3f(33.33));
    return fract((q.x + q.y) * q.z);
}

// Average colour of a square of the picture.
fn block(middle: vec2f, width: f32) -> vec4f {
    var total = vec4f(0.0);
    for (var y = 0; y < 4; y = y + 1) {
        for (var x = 0; x < 4; x = x + 1) {
            let shift = (vec2f(f32(x), f32(y)) + vec2f(0.5)) / 4.0 - vec2f(0.5);
            total = total + weigh(read(middle + shift * width));
        }
    }
    return unweigh(total / 16.0);
}

fn brightness(pixel: vec2f) -> f32 {
    let color = read(pixel);
    return luma(color.rgb) * color.a;
}

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let pixel = input.tex_coord * uniforms.resolution;
    let source = read(pixel);
    let a = arg_a();
    let b = arg_b();
    switch mode() {
        case 0: { // colour split. a: x, y
            let red = weigh(read(pixel - a.xy));
            let middle = weigh(source);
            let blue = weigh(read(pixel + a.xy));
            let alpha = max(max(red.a, middle.a), blue.a);
            return vec4f(vec3f(red.r, middle.g, blue.b) / max(alpha, 0.00001), alpha);
        }
        case 1: { // pixelate. a: block size
            let cell = (floor((pixel - center()) / a.x) + vec2f(0.5)) * a.x;
            return block(center() + cell, a.x);
        }
        case 2: { // halftone. a: dot spacing, angle, keep colours
            let grid = turn(pixel - center(), -a.y) / a.x;
            let cell = floor(grid) + vec2f(0.5);
            let color = block(center() + turn(cell * a.x, a.y), a.x);
            let radius = sqrt(clamp(1.0 - luma(color.rgb), 0.0, 1.0)) * 0.72;
            let soft = 0.75 / a.x;
            let ink = 1.0 - smoothstep(radius - soft, radius + soft, length(grid - cell));
            let ink_color = select(vec3f(0.05), color.rgb * 0.85, a.z > 0.5);
            return vec4f(mix(vec3f(0.97), ink_color, ink), source.a);
        }
        case 3: { // posterise. a: levels
            let steps = max(a.x - 1.0, 1.0);
            return vec4f(floor(source.rgb * steps + vec3f(0.5)) / steps, source.a);
        }
        case 4: { // edges. a: strength, line width, background (0 black, 1 picture, 2 empty). b: colour
            let w = a.y;
            let tl = brightness(pixel + vec2f(-w, -w));
            let tc = brightness(pixel + vec2f(0.0, -w));
            let tr = brightness(pixel + vec2f(w, -w));
            let ml = brightness(pixel + vec2f(-w, 0.0));
            let mr = brightness(pixel + vec2f(w, 0.0));
            let bl = brightness(pixel + vec2f(-w, w));
            let bc = brightness(pixel + vec2f(0.0, w));
            let br = brightness(pixel + vec2f(w, w));
            let gx = tr + 2.0 * mr + br - tl - 2.0 * ml - bl;
            let gy = bl + 2.0 * bc + br - tl - 2.0 * tc - tr;
            let line = smoothstep(0.08, 0.6, length(vec2f(gx, gy)) * a.x);
            if (a.z > 1.5) { return vec4f(b.rgb, line * max(source.a, block(pixel, w * 2.0).a)); }
            let under = select(vec3f(0.0), source.rgb, a.z > 0.5);
            return vec4f(mix(under, b.rgb, line), source.a);
        }
        case 5: { // grain. a: amount, size, frame number, coloured
            let cell = floor(pixel / a.y);
            let first = hash3(vec3f(cell, a.z));
            let noise = select(
                vec3f(first),
                vec3f(first, hash3(vec3f(cell, a.z + 71.0)), hash3(vec3f(cell, a.z + 143.0))),
                a.w > 0.5,
            ) - vec3f(0.5);
            // Strongest in the mid-tones, like film.
            let level = luma(source.rgb);
            let weight = 0.35 + 2.6 * level * (1.0 - level);
            return vec4f(clamp(source.rgb + noise * a.x * weight, vec3f(0.0), vec3f(1.0)), source.a);
        }
        case 6: { // scan lines. a: spacing, darkness, scroll (lines)
            let wave = 0.5 + 0.5 * cos((pixel.y / a.x - a.z) * TAU);
            return vec4f(source.rgb * (1.0 - a.y * (1.0 - wave)), source.a);
        }
        default: { // glow source: keeps only the bright parts. a: threshold. b: tint, tint amount
            let level = max(max(source.r, source.g), source.b);
            let keep = smoothstep(a.x - 0.1, a.x + 0.1, level);
            let tinted = mix(source.rgb, b.rgb * level, b.a);
            return vec4f(tinted, source.a * keep);
        }
    }
}
