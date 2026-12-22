struct VertexOutput {
    @builtin(position) position: vec4f,
    @location(0) tex_coord: vec2f,
}

@group(0) @binding(0) var input_texture: texture_2d<f32>;
@group(0) @binding(1) var input_sampler: sampler;

// Shows how solid the picture is as grey: white is solid, black is see-through.
// The visible canvas can't hold transparency, so see-through exports draw a
// frame a second time with this to read it.
@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let alpha = textureSample(input_texture, input_sampler, input.tex_coord).a;
    return vec4f(vec3f(alpha), 1.0);
}
