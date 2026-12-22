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

// Warp: effects that move pixels around. Modes are listed in warp.ts.

// Layer coordinates: -0.5 to 0.5 across the layer, along its own axes.
fn to_layer(pixel: vec2f) -> vec2f {
    return turn(pixel - center(), -rotation()) / size();
}

fn from_layer(local: vec2f) -> vec2f {
    return center() + turn(local * size(), rotation());
}

fn repeat_cell(value: vec2f, mirrored: bool) -> vec2f {
    let cell = floor(value);
    let inside = value - cell;
    let odd = abs(cell - 2.0 * floor(cell * 0.5)) > vec2f(0.5);
    return select(inside, vec2f(1.0) - inside, vec2<bool>(odd.x && mirrored, odd.y && mirrored));
}

fn move_copy(pixel: vec2f, offset: vec2f, angle: f32, scale: f32) -> vec2f {
    return center() + turn(pixel - center() - offset, -angle) / max(scale, 0.0001);
}

// Builds up the copies from the front one to the back one.
fn copies(pixel: vec2f) -> vec4f {
    let a = arg_a();
    let b = arg_b();
    let count = min(i32(a.x + 0.5), 32);
    var total = vec4f(0.0);
    for (var i = 0; i < count; i = i + 1) {
        // b.z: later copies in front.
        let n = f32(select(i, count - 1 - i, b.z > 0.5));
        var source: vec2f;
        var strength = 1.0;
        if (mode() == 9) {
            // Around a circle. a: count, radius, start angle, turn with the circle. b: scale.
            let angle = a.z + n * TAU / f32(count);
            let offset = turn(vec2f(0.0, -a.y), angle);
            source = move_copy(pixel, offset, select(0.0, angle, a.w > 0.5), b.x);
        } else {
            // In steps. a: count, step x, step y, turn per step. b: scale per step, fade per step.
            source = move_copy(pixel, a.yz * n, a.w * n, pow(b.x, n));
            strength = pow(b.y, n);
        }
        var color = read_empty(source);
        color.a = color.a * strength;
        total = total + weigh(color) * (1.0 - total.a);
        if (total.a > 0.999) { break; }
    }
    return total;
}

fn read_empty(pixel: vec2f) -> vec4f {
    let uv = pixel / uniforms.resolution;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        return vec4f(0.0);
    }
    return textureSampleLevel(input_texture, input_sampler, uv, 0.0);
}

fn warp(pixel: vec2f) -> vec4f {
    let a = arg_a();
    let b = arg_b();
    let offset = pixel - center();
    let r = length(offset);
    switch mode() {
        case 0: { // move. a: x, y, turn, scale. b.x: pivot offset down from the centre
            let pivot = vec2f(0.0, b.x);
            let local = turn(offset - a.xy - pivot, -a.z) / max(a.w, 0.0001);
            return weigh(read(center() + local + pivot));
        }
        case 1: { // wave. a: height, length, phase, direction
            let along = turn(vec2f(1.0, 0.0), a.w + rotation());
            let across = vec2f(-along.y, along.x);
            return weigh(read(pixel + across * a.x * sin(dot(offset, along) / a.y * TAU + a.z)));
        }
        case 2: { // ripple. a: height, length, phase, radius
            let fade = (1.0 - smoothstep(0.0, a.w, r)) * smoothstep(0.0, a.y * 0.5, r);
            let away = offset / max(r, 0.001);
            return weigh(read(pixel + away * a.x * fade * sin(r / a.y * TAU - a.z)));
        }
        case 3: { // twirl. a: turn, radius
            let near = clamp(1.0 - r / a.y, 0.0, 1.0);
            return weigh(read(center() + turn(offset, -a.x * near * near)));
        }
        case 4: { // bulge (positive) or pinch (negative). a: strength, radius
            let n = clamp(r / a.y, 0.0, 1.0);
            let near = 1.0 - n;
            let factor = select(1.0 - 1.5 * a.x * near * near, 1.0 - 0.75 * a.x * (1.0 - n * n), a.x > 0.0);
            return weigh(read(center() + offset * factor));
        }
        case 5: { // mirror. a: angle, offset
            let normal = turn(vec2f(1.0, 0.0), a.x + rotation());
            let distance = dot(offset, normal) - a.y;
            return weigh(read(pixel - normal * 2.0 * max(distance, 0.0)));
        }
        case 6: { // kaleidoscope. a: segments, turn, zoom
            let segment = TAU / a.x;
            let angle = atan2(offset.y, offset.x) - a.y;
            let folded = abs(angle - segment * floor(angle / segment) - segment * 0.5);
            return weigh(read(center() + turn(vec2f(r / a.z, 0.0), folded + rotation())));
        }
        case 7: { // tile: fills the frame. a: count, mirrored, scroll x, scroll y
            let inside = repeat_cell((to_layer(pixel) - a.zw) * a.x + vec2f(0.5), a.y > 0.5);
            return weigh(read_empty(from_layer(inside - vec2f(0.5))));
        }
        case 8: { // grid: stays inside the layer. a: columns, rows, gap (px)
            let local = to_layer(pixel) + vec2f(0.5);
            if (local.x < 0.0 || local.x > 1.0 || local.y < 0.0 || local.y > 1.0) {
                return vec4f(0.0);
            }
            let cell = size() / a.xy;
            let inside = (fract(local * a.xy) - vec2f(0.5)) * cell;
            let picture = max(cell - vec2f(a.z), vec2f(0.0));
            if (abs(inside.x) > picture.x * 0.5 || abs(inside.y) > picture.y * 0.5) {
                return vec4f(0.0);
            }
            // Fill each cell without stretching the picture.
            let fill = max(picture.x / size().x, picture.y / size().y);
            return weigh(read_empty(from_layer(inside / max(fill, 0.0001) / size())));
        }
        default: { return copies(pixel); }
    }
}

@fragment
fn fragment_main(input: VertexOutput) -> @location(0) vec4f {
    let pixel = input.tex_coord * uniforms.resolution;
    // Shrunk pictures need several samples per pixel or they shimmer.
    let per_axis = clamp(i32(uniforms.params[1].w + 0.5), 1, 4);
    var total = vec4f(0.0);
    for (var y = 0; y < per_axis; y = y + 1) {
        for (var x = 0; x < per_axis; x = x + 1) {
            let shift = (vec2f(f32(x), f32(y)) + vec2f(0.5)) / f32(per_axis) - vec2f(0.5);
            total = total + warp(pixel + shift);
        }
    }
    return unweigh(total / f32(per_axis * per_axis));
}
