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

// The picture as it was before this effect's first pass.
@group(2) @binding(0) var original_texture: texture_2d<f32>;

// Layer style: paints with the silhouette from the spread shader (the input)
// around or over the original picture.
@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let pixel = input.tex_coord * uniforms.resolution;
    let shape = textureSampleLevel(input_texture, input_sampler, input.tex_coord, 0.0).a;
    let original = textureSampleLevel(original_texture, input_sampler, input.tex_coord, 0.0);
    let a = arg_a();
    let b = arg_b();
    switch mode() {
        case 0: { // behind the picture. b: colour, opacity
            let under = shape * b.a * (1.0 - original.a);
            let alpha = original.a + under;
            return vec4f((original.rgb * original.a + b.rgb * under) / max(alpha, 0.00001), alpha);
        }
        case 1: { // border outside. b: colour, opacity
            let ring = max(shape - original.a, 0.0) * b.a;
            let alpha = original.a + ring;
            return vec4f((original.rgb * original.a + b.rgb * ring) / max(alpha, 0.00001), alpha);
        }
        case 2: { // border inside. The input is the grown outside. b: colour, opacity
            let ring = clamp((shape - (1.0 - original.a)) / max(original.a, 0.00001), 0.0, 1.0);
            return vec4f(mix(original.rgb, b.rgb, ring * b.a), original.a);
        }
        case 5: { // plain backdrop, for thumbnails. b: colour
            let picture = textureSampleLevel(input_texture, input_sampler, input.tex_coord, 0.0);
            return vec4f(mix(b.rgb, picture.rgb, picture.a), 1.0);
        }
        default: { // gradient, 3 linear or 4 radial. a: first colour, angle. b: second colour, amount
            let local = turn(pixel - center(), -rotation());
            let half_size = size() * 0.5;
            let along = turn(vec2f(1.0, 0.0), a.w);
            let reach = dot(abs(along), half_size);
            let linear = dot(local, along) / reach * 0.5 + 0.5;
            let radial = length(local) / max(half_size.x, half_size.y);
            let position = clamp(select(linear, radial, mode() == 4), 0.0, 1.0);
            return vec4f(mix(original.rgb, mix(a.rgb, b.rgb, position), b.a), original.a);
        }
    }
}
