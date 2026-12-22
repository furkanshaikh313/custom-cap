// Averages a layer over the places it passes through while the shutter is open.
struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) tex_coord: vec2f,
}

// Must match MAX_MOTION_SAMPLES in compositor.rs and motion-blur/sample.ts.
const MAX_SAMPLES: u32 = 64u;

struct MotionSample {
    // center.xy, size.xy
    placement: vec4f,
    // rotation_radians, flip_x, flip_y, unused
    orientation: vec4f,
}

struct MotionBlurUniforms {
    resolution: vec2f,
    count: f32,
    opacity: f32,
    samples: array<MotionSample, 64>,
}

@group(0) @binding(0) var source_texture: texture_2d<f32>;
@group(0) @binding(1) var source_sampler: sampler;
@group(1) @binding(0) var<uniform> uniforms: MotionBlurUniforms;

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let pixel = input.tex_coord * uniforms.resolution;
    let count = min(u32(uniforms.count), MAX_SAMPLES);
    var total = vec4f(0.0);

    for (var i = 0u; i < count; i = i + 1u) {
        let placement = uniforms.samples[i].placement;
        let orientation = uniforms.samples[i].orientation;
        let offset = pixel - placement.xy;
        let c = cos(orientation.x);
        let s = sin(orientation.x);
        let local = vec2f(offset.x * c + offset.y * s, -offset.x * s + offset.y * c);
        let uv = local / placement.zw + vec2f(0.5);
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
            continue;
        }
        let sample_uv = vec2f(
            select(uv.x, 1.0 - uv.x, orientation.y > 0.5),
            select(uv.y, 1.0 - uv.y, orientation.z > 0.5),
        );
        let color = textureSampleLevel(source_texture, source_sampler, sample_uv, 0.0);
        // Weight by alpha so transparent areas don't darken the edges.
        total = total + vec4f(color.rgb * color.a, color.a);
    }

    if (total.a <= 0.0) {
        return vec4f(0.0);
    }
    return vec4f(total.rgb / total.a, total.a / f32(count) * uniforms.opacity);
}
