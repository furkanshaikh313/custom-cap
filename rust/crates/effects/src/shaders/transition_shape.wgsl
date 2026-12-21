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

const PI: f32 = 3.14159265;
const TAU: f32 = 6.2831853;

fn hash2(p: vec2f) -> f32 {
    return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453);
}

// Distance-like metric for "grow from the centre" shapes. p is centred,
// in aspect-corrected units (x scaled by width / height). Larger = later.
fn shape_metric(shape: i32, p: vec2f) -> f32 {
    let r = length(p);
    // Angle with 0 pointing up, increasing clockwise (screen y points down).
    let a = atan2(p.x, -p.y);
    switch shape {
        case 0: { return max(abs(p.x), abs(p.y)); }                 // box
        case 1: { return abs(p.x) + abs(p.y); }                     // diamond
        case 2: { return min(abs(p.x), abs(p.y)); }                 // cross
        case 3: {                                                   // star (5 points)
            let f = 0.55 + 0.45 * pow(abs(cos(2.5 * a)), 2.0);
            return r / f;
        }
        case 4: {                                                   // heart
            let q = vec2f(p.x, -p.y + 0.12);
            let tt = atan2(q.y, q.x);
            let s = sin(tt);
            let rh = (s * sqrt(abs(cos(tt)))) / (s + 1.4) - 2.0 * s + 2.0;
            return length(q) / max(rh * 0.22, 0.0001);
        }
        case 5, 6, 7: {                                             // triangle, pentagon, hexagon
            var n = 3.0;
            if (shape == 6) { n = 5.0; }
            if (shape == 7) { n = 6.0; }
            let sector = TAU / n;
            // Odd polygons get a vertex at the top (an edge normal points down).
            var turn = a + PI;
            if (shape != 7) { turn = turn + sector * 0.5; }
            let local = turn - sector * floor(turn / sector) - sector * 0.5;
            return r * cos(local);
        }
        case 8: { return min(abs(p.x - p.y), abs(p.x + p.y)); }     // X
        case 9: { return abs(p.x); }                                // barn door (vertical opening)
        case 10: { return abs(p.y); }                               // barn door (horizontal opening)
        default: { return r; }
    }
}

// Reveal order in [0, 1] for each pixel: pixels with a smaller value appear first.
fn reveal_order(shape: i32, uv: vec2f, aspect: f32, bands: f32, rgb: vec3f) -> f32 {
    let centred = uv - 0.5;
    if (shape <= 10) {
        // Oval-style shapes use frame units; the rest are aspect-corrected.
        let p = centred * vec2f(aspect, 1.0);
        let m = shape_metric(shape, p);
        let c0 = shape_metric(shape, vec2f(-0.5, -0.5) * vec2f(aspect, 1.0));
        let c1 = shape_metric(shape, vec2f(0.5, -0.5) * vec2f(aspect, 1.0));
        let c2 = shape_metric(shape, vec2f(-0.5, 0.5) * vec2f(aspect, 1.0));
        let c3 = shape_metric(shape, vec2f(0.5, 0.5) * vec2f(aspect, 1.0));
        var far = max(max(c0, c1), max(c2, c3));
        // Edge midpoints matter for shapes whose extreme is not at a corner.
        far = max(far, max(shape_metric(shape, vec2f(0.5 * aspect, 0.0)), shape_metric(shape, vec2f(0.0, 0.5))));
        return m / max(far, 0.0001);
    }
    switch shape {
        case 11: { return length(centred) / length(vec2f(0.5, 0.5)); }          // oval (frame-shaped)
        case 12: {                                                              // clock wipe
            let a = atan2(centred.x, -centred.y);
            return fract(a / TAU + 1.0);
        }
        case 13: {                                                              // radial wipe from top-left
            return atan2(uv.y, max(uv.x, 0.0001)) / (PI * 0.5);
        }
        case 14: {                                                              // spiral
            let a = fract(atan2(centred.x, -centred.y) / TAU + 1.0);
            let rr = length(centred * vec2f(aspect, 1.0)) / length(vec2f(0.5 * aspect, 0.5));
            let turns = 3.0;
            return clamp((floor(rr * turns - a + 1.0) + a) / (turns + 1.0), 0.0, 1.0);
        }
        case 15: { return fract(uv.y * bands); }                                // venetian blinds
        case 16: { return fract(uv.x * bands); }                                // vertical blinds
        case 17: {                                                              // checkerboard
            let cell = floor(uv * vec2f(bands * aspect, bands));
            let odd = (cell.x + cell.y) - 2.0 * floor((cell.x + cell.y) * 0.5);
            return fract(uv.x * bands * aspect) * 0.5 + odd * 0.5;
        }
        case 18: {                                                              // band wipe
            let band = floor(uv.y * bands);
            let odd = band - 2.0 * floor(band * 0.5);
            return select(uv.x, 1.0 - uv.x, odd > 0.5);
        }
        case 19: {                                                              // random blocks
            return hash2(floor(uv * vec2f(bands * aspect, bands)));
        }
        case 20: { return hash2(floor(uv * uniforms.resolution)); }             // dither dissolve
        case 21: { return 1.0 - luma(rgb); }                                    // luma fade (brights first)
        default: { return uv.x; }
    }
}

// Shape transition mask for the incoming clip.
// Params: 0 shape id, 1 progress, 2 softness, 3 aspect, 4 bands, 5 split amount.
@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let shape = i32(round(param(0u)));
    let progress = clamp(param(1u), 0.0, 1.0);
    let softness = max(param(2u), 0.0001);
    let aspect = max(param(3u), 0.0001);
    let bands = max(param(4u), 1.0);

    if (shape == 30) {
        // Split: the two halves slide in from the left and right edges.
        let shift = clamp(param(5u), 0.0, 1.0) * 0.5;
        let left = input.tex_coord.x < 0.5;
        var sample_uv = input.tex_coord;
        sample_uv.x = select(sample_uv.x - shift, sample_uv.x + shift, left);
        let inside = select(sample_uv.x >= 0.5, sample_uv.x < 0.5, left);
        let source = textureSample(input_texture, input_sampler, clamp(sample_uv, vec2f(0.0), vec2f(1.0)));
        return vec4f(source.rgb, source.a * select(0.0, 1.0, inside));
    }

    let source = textureSample(input_texture, input_sampler, input.tex_coord);
    let order = reveal_order(shape, input.tex_coord, aspect, bands, source.rgb);
    let edge = progress * (1.0 + softness);
    let alpha = 1.0 - smoothstep(edge - softness, edge, order);
    return vec4f(source.rgb, source.a * alpha);
}
