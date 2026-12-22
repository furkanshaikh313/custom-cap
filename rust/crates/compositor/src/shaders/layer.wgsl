struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) tex_coord: vec2f,
}

struct LayerUniforms {
    resolution: vec2f,
    opacity: f32,
    _padding: f32,
    // Rows of the matrix from a canvas pixel to a place on the texture.
    canvas_to_texture: array<vec4f, 3>,
}

@group(0) @binding(0) var source_texture: texture_2d<f32>;
@group(0) @binding(1) var source_sampler: sampler;
@group(1) @binding(0) var<uniform> uniforms: LayerUniforms;

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let pixel = vec3f(input.tex_coord * uniforms.resolution, 1.0);
    let depth = dot(uniforms.canvas_to_texture[2].xyz, pixel);
    // Behind the camera.
    if (depth <= 0.0) {
        return vec4f(0.0);
    }
    let uv = vec2f(
        dot(uniforms.canvas_to_texture[0].xyz, pixel),
        dot(uniforms.canvas_to_texture[1].xyz, pixel),
    ) / depth;

    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        return vec4f(0.0);
    }

    let color = textureSampleLevel(source_texture, source_sampler, uv, 0.0);
    return vec4f(color.rgb, color.a * uniforms.opacity);
}
