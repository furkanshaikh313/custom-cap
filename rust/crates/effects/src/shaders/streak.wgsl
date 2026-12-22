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

// Streak: blurs along a line, around the centre or towards it.
// a: amount, angle. Amount is px (0), radians (1) or a share of the distance (2).
const SAMPLES: i32 = 64;

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let pixel = input.tex_coord * uniforms.resolution;
    let a = arg_a();
    let offset = pixel - center();
    let line = turn(vec2f(a.x, 0.0), a.y + rotation());
    var total = vec4f(0.0);
    for (var i = 0; i < SAMPLES; i = i + 1) {
        let t = (f32(i) + 0.5) / f32(SAMPLES) - 0.5;
        var source: vec2f;
        switch mode() {
            case 0: { source = pixel + line * t; }
            case 1: { source = center() + turn(offset, a.x * t); }
            default: { source = center() + offset * (1.0 + a.x * t); }
        }
        total = total + weigh(read(source));
    }
    return unweigh(total / f32(SAMPLES));
}
