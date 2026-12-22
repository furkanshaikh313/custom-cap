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

// Spread: works on the layer's silhouette only. The colour is dropped.
const RING: i32 = 16;

fn solid(pixel: vec2f, outside: f32) -> f32 {
    let uv = pixel / uniforms.resolution;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        return outside;
    }
    return textureSampleLevel(input_texture, input_sampler, uv, 0.0).a;
}

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let pixel = input.tex_coord * uniforms.resolution;
    let a = arg_a();
    var alpha = 0.0;
    switch mode() {
        case 0: { // grow. a: radius, ring turn. b.x: alpha past the edge of the frame
            let outside = arg_b().x;
            alpha = solid(pixel, outside);
            for (var i = 0; i < RING; i = i + 1) {
                let angle = a.y + f32(i) * TAU / f32(RING);
                alpha = max(alpha, solid(pixel + turn(vec2f(a.x, 0.0), angle), outside));
            }
        }
        case 1: { alpha = 1.0 - solid(pixel, 0.0); } // swap inside and outside
        default: { alpha = solid(pixel - a.xy, 0.0); } // shift. a: x, y
    }
    return vec4f(0.0, 0.0, 0.0, alpha);
}
