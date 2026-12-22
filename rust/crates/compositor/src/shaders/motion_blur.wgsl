// Averages a layer over the places it passes through while the shutter is open.
struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) tex_coord: vec2f,
}

// Must match MAX_MOTION_SAMPLES in compositor.rs and motion-blur/sample.ts.
const MAX_SAMPLES: u32 = 64u;

struct MotionSample {
    // Rows of the matrix from a canvas pixel to a place on the texture.
    canvas_to_texture: array<vec4f, 3>,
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
    let pixel = vec3f(input.tex_coord * uniforms.resolution, 1.0);
    let count = min(u32(uniforms.count), MAX_SAMPLES);
    var total = vec4f(0.0);

    for (var i = 0u; i < count; i = i + 1u) {
        let depth = dot(uniforms.samples[i].canvas_to_texture[2].xyz, pixel);
        if (depth <= 0.0) {
            continue;
        }
        let uv = vec2f(
            dot(uniforms.samples[i].canvas_to_texture[0].xyz, pixel),
            dot(uniforms.samples[i].canvas_to_texture[1].xyz, pixel),
        ) / depth;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
            continue;
        }
        let color = textureSampleLevel(source_texture, source_sampler, uv, 0.0);
        // Weight by alpha so transparent areas don't darken the edges.
        total = total + vec4f(color.rgb * color.a, color.a);
    }

    if (total.a <= 0.0) {
        return vec4f(0.0);
    }
    return vec4f(total.rgb / total.a, total.a / f32(count) * uniforms.opacity);
}
