use std::collections::HashMap;

use gpu::{FULLSCREEN_SHADER_SOURCE, GpuContext};
use thiserror::Error;
use wgpu::util::DeviceExt;

use crate::{EffectPass, UniformValue};

const GAUSSIAN_BLUR_SHADER_ID: &str = "gaussian-blur";

/// LUTs are resampled to 17 x 17 x 17 by the editor and packed as RGB triples.
pub const LUT_SIZE: usize = 17;
const LUT_TABLE_FLOATS: usize = LUT_SIZE * LUT_SIZE * LUT_SIZE * 3;
const LUT_PARAM_VEC4S: usize = (2 + LUT_TABLE_FLOATS).div_ceil(4);

/// Default `params` capacity in vec4s; shaders that need more declare it in their spec.
const DEFAULT_PARAM_VEC4S: usize = 4;
/// Uniform buffers are limited to 64 KiB in WebGPU; 8 header floats come first.
const MAX_UNIFORM_FLOATS: usize = 65536 / 4;

/// Uniforms shared by the shaders that work on a placed layer: which effect to run, where
/// the layer is, and eight numbers whose meaning depends on the mode.
const LAYER_EFFECT_LAYOUT: UniformLayout = UniformLayout::Packed(&[
    ("u_mode", 1),
    ("u_edge", 1),
    ("u_center", 2),
    ("u_size", 2),
    ("u_rotation", 1),
    ("u_samples", 1),
    ("u_a", 4),
    ("u_b", 4),
]);

/// How a shader's named uniforms map onto the shared uniform buffer.
enum UniformLayout {
    /// Legacy layout used by the gaussian blur: `u_sigma`, `u_step`, `u_direction`.
    GaussianBlur,
    /// Named uniforms packed in order into the flat `params` array.
    /// Each entry is `(name, component_count)`.
    Packed(&'static [(&'static str, usize)]),
}

struct ShaderSpec {
    id: &'static str,
    source: &'static str,
    layout: UniformLayout,
    /// Size of the shader's `params` array, in vec4s (must match the WGSL struct).
    param_vec4s: usize,
}

const SHADERS: &[ShaderSpec] = &[
    ShaderSpec {
        id: GAUSSIAN_BLUR_SHADER_ID,
        source: include_str!("shaders/gaussian_blur.wgsl"),
        param_vec4s: DEFAULT_PARAM_VEC4S,
        layout: UniformLayout::GaussianBlur,
    },
    ShaderSpec {
        id: "chroma-key",
        source: include_str!("shaders/chroma_key.wgsl"),
        param_vec4s: DEFAULT_PARAM_VEC4S,
        layout: UniformLayout::Packed(&[
            ("u_key_color", 3),
            ("u_intensity", 1),
            ("u_shadow", 1),
            ("u_edge_feather", 1),
            ("u_spill", 1),
            ("u_cleanup", 1),
        ]),
    },
    ShaderSpec {
        id: "color-adjust",
        source: include_str!("shaders/color_adjust.wgsl"),
        param_vec4s: 5,
        layout: UniformLayout::Packed(&[
            ("u_brightness", 1),
            ("u_contrast", 1),
            ("u_saturation", 1),
            ("u_exposure", 1),
            ("u_temperature", 1),
            ("u_tint", 1),
            ("u_highlights", 1),
            ("u_shadows", 1),
            ("u_vignette", 1),
            ("u_sharpen", 1),
            ("u_fade", 1),
            ("u_grain", 1),
            ("u_vibrance", 1),
            ("u_whites", 1),
            ("u_blacks", 1),
            ("u_brilliance", 1),
            ("u_clarity", 1),
        ]),
    },
    ShaderSpec {
        id: "color-matrix",
        source: include_str!("shaders/color_matrix.wgsl"),
        param_vec4s: DEFAULT_PARAM_VEC4S,
        layout: UniformLayout::Packed(&[
            ("u_row_r", 4),
            ("u_row_g", 4),
            ("u_row_b", 4),
            ("u_strength", 1),
        ]),
    },
    ShaderSpec {
        id: "color-fade",
        source: include_str!("shaders/color_fade.wgsl"),
        param_vec4s: DEFAULT_PARAM_VEC4S,
        layout: UniformLayout::Packed(&[("u_color", 3), ("u_amount", 1)]),
    },
    ShaderSpec {
        id: "alpha-view",
        source: include_str!("shaders/alpha_view.wgsl"),
        param_vec4s: DEFAULT_PARAM_VEC4S,
        layout: UniformLayout::Packed(&[]),
    },
    ShaderSpec {
        id: "transition-wipe",
        source: include_str!("shaders/transition_wipe.wgsl"),
        param_vec4s: DEFAULT_PARAM_VEC4S,
        layout: UniformLayout::Packed(&[
            ("u_wipe_direction", 2),
            ("u_progress", 1),
            ("u_softness", 1),
        ]),
    },
    ShaderSpec {
        id: "transition-iris",
        source: include_str!("shaders/transition_iris.wgsl"),
        param_vec4s: DEFAULT_PARAM_VEC4S,
        layout: UniformLayout::Packed(&[
            ("u_progress", 1),
            ("u_softness", 1),
            ("u_aspect", 1),
        ]),
    },
    ShaderSpec {
        id: "transition-shape",
        source: include_str!("shaders/transition_shape.wgsl"),
        param_vec4s: DEFAULT_PARAM_VEC4S,
        layout: UniformLayout::Packed(&[
            ("u_shape", 1),
            ("u_progress", 1),
            ("u_softness", 1),
            ("u_aspect", 1),
            ("u_bands", 1),
            ("u_split", 1),
        ]),
    },
    ShaderSpec {
        id: "hsl",
        source: include_str!("shaders/hsl.wgsl"),
        param_vec4s: 6,
        layout: UniformLayout::Packed(&[
            ("u_red", 3),
            ("u_orange", 3),
            ("u_yellow", 3),
            ("u_green", 3),
            ("u_cyan", 3),
            ("u_blue", 3),
            ("u_purple", 3),
            ("u_magenta", 3),
        ]),
    },
    ShaderSpec {
        id: "curves",
        source: include_str!("shaders/curves.wgsl"),
        param_vec4s: 15,
        layout: UniformLayout::Packed(&[
            ("u_luma", 15),
            ("u_red", 15),
            ("u_green", 15),
            ("u_blue", 15),
        ]),
    },
    ShaderSpec {
        id: "color-wheels",
        source: include_str!("shaders/color_wheels.wgsl"),
        param_vec4s: 4,
        layout: UniformLayout::Packed(&[
            ("u_shadows", 3),
            ("u_midtones", 3),
            ("u_highlights", 3),
            ("u_offset", 3),
            ("u_intensity", 1),
        ]),
    },
    ShaderSpec {
        id: "lut",
        source: include_str!("shaders/lut.wgsl"),
        param_vec4s: LUT_PARAM_VEC4S,
        layout: UniformLayout::Packed(&[
            ("u_intensity", 1),
            ("u_skin_protect", 1),
            ("u_table", LUT_TABLE_FLOATS),
        ]),
    },
    ShaderSpec {
        id: "glitch",
        source: include_str!("shaders/glitch.wgsl"),
        param_vec4s: DEFAULT_PARAM_VEC4S,
        layout: UniformLayout::Packed(&[("u_amount", 1), ("u_seed", 1)]),
    },
    ShaderSpec {
        id: "warp",
        source: include_str!("shaders/warp.wgsl"),
        param_vec4s: DEFAULT_PARAM_VEC4S,
        layout: LAYER_EFFECT_LAYOUT,
    },
    ShaderSpec {
        id: "streak",
        source: include_str!("shaders/streak.wgsl"),
        param_vec4s: DEFAULT_PARAM_VEC4S,
        layout: LAYER_EFFECT_LAYOUT,
    },
    ShaderSpec {
        id: "stylise",
        source: include_str!("shaders/stylise.wgsl"),
        param_vec4s: DEFAULT_PARAM_VEC4S,
        layout: LAYER_EFFECT_LAYOUT,
    },
    ShaderSpec {
        id: "spread",
        source: include_str!("shaders/spread.wgsl"),
        param_vec4s: DEFAULT_PARAM_VEC4S,
        layout: LAYER_EFFECT_LAYOUT,
    },
    ShaderSpec {
        id: "layer-style",
        source: include_str!("shaders/layer_style.wgsl"),
        param_vec4s: DEFAULT_PARAM_VEC4S,
        layout: LAYER_EFFECT_LAYOUT,
    },
    ShaderSpec {
        id: "glow",
        source: include_str!("shaders/glow.wgsl"),
        param_vec4s: DEFAULT_PARAM_VEC4S,
        layout: UniformLayout::Packed(&[("u_strength", 1)]),
    },
];

pub struct ApplyEffectsOptions<'a> {
    pub source: &'a wgpu::Texture,
    pub width: u32,
    pub height: u32,
    pub passes: &'a [EffectPass],
}

pub struct EffectPipeline {
    uniform_bind_group_layout: wgpu::BindGroupLayout,
    pipelines: HashMap<String, wgpu::RenderPipeline>,
}

#[derive(Debug, Error)]
pub enum EffectsError {
    #[error("At least one effect pass is required")]
    MissingEffectPasses,
    #[error("Unknown effect shader '{shader}'")]
    UnknownEffectShader { shader: String },
    #[error("Missing uniform '{uniform}' for shader '{shader}'")]
    MissingUniform { shader: String, uniform: String },
    #[error("Uniform '{uniform}' for shader '{shader}' must be a number")]
    InvalidNumberUniform { shader: String, uniform: String },
    #[error(
        "Uniform '{uniform}' for shader '{shader}' must be a vector of length {expected_length}"
    )]
    InvalidVectorUniform {
        shader: String,
        uniform: String,
        expected_length: usize,
    },
    #[error("Shader '{shader}' does not support uniform '{uniform}'")]
    UnsupportedUniform { shader: String, uniform: String },
}

/// Header floats before `params`: resolution (2), direction (2), scalars (4).
const HEADER_FLOATS: usize = 8;

impl EffectPipeline {
    pub fn new(context: &GpuContext) -> Self {
        let uniform_bind_group_layout =
            context
                .device()
                .create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                    label: Some("effects-uniform-bind-group-layout"),
                    entries: &[wgpu::BindGroupLayoutEntry {
                        binding: 0,
                        visibility: wgpu::ShaderStages::FRAGMENT,
                        ty: wgpu::BindingType::Buffer {
                            ty: wgpu::BufferBindingType::Uniform,
                            has_dynamic_offset: false,
                            min_binding_size: None,
                        },
                        count: None,
                    }],
                });
        let vertex_shader_module =
            context
                .device()
                .create_shader_module(wgpu::ShaderModuleDescriptor {
                    label: Some("effects-fullscreen-shader"),
                    source: wgpu::ShaderSource::Wgsl(FULLSCREEN_SHADER_SOURCE.into()),
                });
        let pipeline_layout =
            context
                .device()
                .create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                    label: Some("effects-pipeline-layout"),
                    bind_group_layouts: &[
                        Some(context.texture_sampler_bind_group_layout()),
                        Some(&uniform_bind_group_layout),
                        // The picture before the first pass, for shaders that add to it.
                        Some(context.texture_sampler_bind_group_layout()),
                    ],
                    immediate_size: 0,
                });
        let pipelines = SHADERS
            .iter()
            .map(|spec| {
                let module =
                    context
                        .device()
                        .create_shader_module(wgpu::ShaderModuleDescriptor {
                            label: Some(spec.id),
                            source: wgpu::ShaderSource::Wgsl(spec.source.into()),
                        });
                let pipeline =
                    context
                        .device()
                        .create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                            label: Some(spec.id),
                            layout: Some(&pipeline_layout),
                            vertex: wgpu::VertexState {
                                module: &vertex_shader_module,
                                entry_point: Some("vertex_main"),
                                buffers: &[wgpu::VertexBufferLayout {
                                    array_stride: std::mem::size_of::<[f32; 2]>() as u64,
                                    step_mode: wgpu::VertexStepMode::Vertex,
                                    attributes: &[wgpu::VertexAttribute {
                                        format: wgpu::VertexFormat::Float32x2,
                                        offset: 0,
                                        shader_location: 0,
                                    }],
                                }],
                                compilation_options: wgpu::PipelineCompilationOptions::default(),
                            },
                            fragment: Some(wgpu::FragmentState {
                                module: &module,
                                entry_point: Some("fragment_main"),
                                targets: &[Some(wgpu::ColorTargetState {
                                    format: context.texture_format(),
                                    blend: None,
                                    write_mask: wgpu::ColorWrites::ALL,
                                })],
                                compilation_options: wgpu::PipelineCompilationOptions::default(),
                            }),
                            primitive: wgpu::PrimitiveState::default(),
                            depth_stencil: None,
                            multisample: wgpu::MultisampleState::default(),
                            multiview_mask: None,
                            cache: None,
                        });
                (spec.id.to_string(), pipeline)
            })
            .collect::<HashMap<_, _>>();

        Self {
            uniform_bind_group_layout,
            pipelines,
        }
    }

    pub fn apply(
        &self,
        context: &GpuContext,
        ApplyEffectsOptions {
            source,
            width,
            height,
            passes,
        }: ApplyEffectsOptions<'_>,
    ) -> Result<wgpu::Texture, EffectsError> {
        let mut encoder =
            context
                .device()
                .create_command_encoder(&wgpu::CommandEncoderDescriptor {
                    label: Some("effects-command-encoder"),
                });
        let output = self.apply_with_encoder(
            context,
            &mut encoder,
            ApplyEffectsOptions {
                source,
                width,
                height,
                passes,
            },
        )?;
        context.queue().submit([encoder.finish()]);
        Ok(output)
    }

    pub fn apply_with_encoder(
        &self,
        context: &GpuContext,
        encoder: &mut wgpu::CommandEncoder,
        ApplyEffectsOptions {
            source,
            width,
            height,
            passes,
        }: ApplyEffectsOptions<'_>,
    ) -> Result<wgpu::Texture, EffectsError> {
        let mut current_texture: Option<wgpu::Texture> = None;
        let original_bind_group = create_texture_bind_group(context, source);

        for pass in passes {
            let input_texture = current_texture.as_ref().unwrap_or(source);
            let output_texture =
                context.create_render_texture(width, height, "effects-pass-output");
            let output_view = output_texture.create_view(&wgpu::TextureViewDescriptor::default());
            let texture_bind_group = create_texture_bind_group(context, input_texture);
            let uniform_buffer =
                context
                    .device()
                    .create_buffer_init(&wgpu::util::BufferInitDescriptor {
                        label: Some("effects-uniform-buffer"),
                        contents: bytemuck::cast_slice(&pack_effect_uniforms(pass, width, height)?),
                        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
                    });
            let uniform_bind_group =
                context
                    .device()
                    .create_bind_group(&wgpu::BindGroupDescriptor {
                        label: Some("effects-uniform-bind-group"),
                        layout: &self.uniform_bind_group_layout,
                        entries: &[wgpu::BindGroupEntry {
                            binding: 0,
                            resource: uniform_buffer.as_entire_binding(),
                        }],
                    });
            let pipeline = self.pipelines.get(&pass.shader).ok_or_else(|| {
                EffectsError::UnknownEffectShader {
                    shader: pass.shader.clone(),
                }
            })?;

            {
                let mut render_pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some("effects-render-pass"),
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view: &output_view,
                        resolve_target: None,
                        depth_slice: None,
                        ops: wgpu::Operations {
                            load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                            store: wgpu::StoreOp::Store,
                        },
                    })],
                    depth_stencil_attachment: None,
                    occlusion_query_set: None,
                    timestamp_writes: None,
                    multiview_mask: None,
                });
                render_pass.set_pipeline(pipeline);
                render_pass.set_vertex_buffer(0, context.fullscreen_quad().slice(..));
                render_pass.set_bind_group(0, &texture_bind_group, &[]);
                render_pass.set_bind_group(1, &uniform_bind_group, &[]);
                render_pass.set_bind_group(2, &original_bind_group, &[]);
                render_pass.draw(0..6, 0..1);
            }

            current_texture = Some(output_texture);
        }

        current_texture.ok_or(EffectsError::MissingEffectPasses)
    }
}

fn create_texture_bind_group(context: &GpuContext, texture: &wgpu::Texture) -> wgpu::BindGroup {
    let view = texture.create_view(&wgpu::TextureViewDescriptor::default());
    context
        .device()
        .create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("effects-texture-bind-group"),
            layout: context.texture_sampler_bind_group_layout(),
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: wgpu::BindingResource::TextureView(&view),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::Sampler(context.linear_sampler()),
                },
            ],
        })
}

fn pack_effect_uniforms(
    pass: &EffectPass,
    width: u32,
    height: u32,
) -> Result<Vec<f32>, EffectsError> {
    let shader = pass.shader.as_str();
    let spec = SHADERS
        .iter()
        .find(|spec| spec.id == shader)
        .ok_or_else(|| EffectsError::UnknownEffectShader {
            shader: shader.to_string(),
        })?;
    let mut buffer = vec![0.0f32; HEADER_FLOATS + spec.param_vec4s * 4];
    buffer[0] = width as f32;
    buffer[1] = height as f32;

    match spec.layout {
        UniformLayout::GaussianBlur => {
            let sigma = read_number_uniform(pass, "u_sigma")?;
            let step = read_number_uniform(pass, "u_step")?;
            let direction = read_vec2_uniform(pass, "u_direction")?;
            buffer[2] = direction[0];
            buffer[3] = direction[1];
            buffer[4] = sigma;
            buffer[5] = step;
            reject_unknown_uniforms(pass, &["u_sigma", "u_step", "u_direction"])?;
        }
        UniformLayout::Packed(fields) => {
            let mut offset = HEADER_FLOATS;
            for (name, components) in fields {
                let values = read_uniform_components(pass, name, *components)?;
                buffer[offset..offset + components].copy_from_slice(&values);
                offset += components;
            }
            let names: Vec<&str> = fields.iter().map(|(name, _)| *name).collect();
            reject_unknown_uniforms(pass, &names)?;
        }
    }

    Ok(buffer)
}

fn reject_unknown_uniforms(pass: &EffectPass, allowed: &[&str]) -> Result<(), EffectsError> {
    for uniform in pass.uniforms.keys() {
        if !allowed.contains(&uniform.as_str()) {
            return Err(EffectsError::UnsupportedUniform {
                shader: pass.shader.clone(),
                uniform: uniform.clone(),
            });
        }
    }
    Ok(())
}

fn read_uniform_components(
    pass: &EffectPass,
    uniform: &str,
    components: usize,
) -> Result<Vec<f32>, EffectsError> {
    if components == 1 {
        return Ok(vec![read_number_uniform(pass, uniform)?]);
    }
    let Some(value) = pass.uniforms.get(uniform) else {
        return Err(EffectsError::MissingUniform {
            shader: pass.shader.clone(),
            uniform: uniform.to_string(),
        });
    };
    match value {
        UniformValue::Vector(values) if values.len() == components => Ok(values.clone()),
        _ => Err(EffectsError::InvalidVectorUniform {
            shader: pass.shader.clone(),
            uniform: uniform.to_string(),
            expected_length: components,
        }),
    }
}

fn read_number_uniform(pass: &EffectPass, uniform: &str) -> Result<f32, EffectsError> {
    let Some(value) = pass.uniforms.get(uniform) else {
        return Err(EffectsError::MissingUniform {
            shader: pass.shader.clone(),
            uniform: uniform.to_string(),
        });
    };
    match value {
        UniformValue::Number(value) => Ok(*value),
        UniformValue::Vector(_) => Err(EffectsError::InvalidNumberUniform {
            shader: pass.shader.clone(),
            uniform: uniform.to_string(),
        }),
    }
}

fn read_vec2_uniform(pass: &EffectPass, uniform: &str) -> Result<[f32; 2], EffectsError> {
    let Some(value) = pass.uniforms.get(uniform) else {
        return Err(EffectsError::MissingUniform {
            shader: pass.shader.clone(),
            uniform: uniform.to_string(),
        });
    };
    let UniformValue::Vector(values) = value else {
        return Err(EffectsError::InvalidVectorUniform {
            shader: pass.shader.clone(),
            uniform: uniform.to_string(),
            expected_length: 2,
        });
    };
    if values.len() != 2 {
        return Err(EffectsError::InvalidVectorUniform {
            shader: pass.shader.clone(),
            uniform: uniform.to_string(),
            expected_length: 2,
        });
    }
    Ok([values[0], values[1]])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn validate(source: &str) -> Result<(), String> {
        let module = naga::front::wgsl::parse_str(source).map_err(|e| e.emit_to_string(source))?;
        naga::valid::Validator::new(
            naga::valid::ValidationFlags::all(),
            naga::valid::Capabilities::empty(),
        )
        .validate(&module)
        .map_err(|e| format!("{e:?}"))?;
        Ok(())
    }

    #[test]
    fn every_effect_shader_is_valid_wgsl() {
        for spec in SHADERS {
            if let Err(error) = validate(spec.source) {
                panic!("shader '{}' failed validation:\n{error}", spec.id);
            }
        }
    }

    #[test]
    fn every_shader_file_is_registered() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src/shaders");
        let registered: Vec<&str> = SHADERS.iter().map(|spec| spec.source).collect();
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            let source = std::fs::read_to_string(&path).unwrap();
            assert!(
                registered.contains(&source.as_str()),
                "{} is not in the SHADERS table",
                path.display()
            );
        }
    }

    #[test]
    fn packed_params_fit_in_the_uniform_buffer() {
        for spec in SHADERS {
            if let UniformLayout::Packed(fields) = spec.layout {
                let total: usize = fields.iter().map(|(_, n)| n).sum();
                assert!(total <= spec.param_vec4s * 4, "{} uses {total} params", spec.id);
            }
            assert!(HEADER_FLOATS + spec.param_vec4s * 4 <= MAX_UNIFORM_FLOATS, "{} is too big", spec.id);
            // The blur has its own layout, and some shaders take no parameters.
            if matches!(
                spec.layout,
                UniformLayout::GaussianBlur | UniformLayout::Packed(&[])
            ) {
                continue;
            }
            let declared = format!("params: array<vec4f, {}>", spec.param_vec4s);
            assert!(
                spec.source.contains(&declared),
                "{} must declare `{declared}` to match its spec",
                spec.id
            );
        }
    }

    #[test]
    fn packs_chroma_key_uniforms_in_order() {
        let pass = EffectPass {
            shader: "chroma-key".into(),
            uniforms: HashMap::from([
                ("u_key_color".into(), UniformValue::Vector(vec![0.0, 1.0, 0.0])),
                ("u_intensity".into(), UniformValue::Number(0.5)),
                ("u_shadow".into(), UniformValue::Number(0.1)),
                ("u_edge_feather".into(), UniformValue::Number(0.2)),
                ("u_spill".into(), UniformValue::Number(0.3)),
                ("u_cleanup".into(), UniformValue::Number(0.4)),
            ]),
        };
        let buffer = pack_effect_uniforms(&pass, 1920, 1080).unwrap();
        assert_eq!(&buffer[..2], &[1920.0, 1080.0]);
        assert_eq!(&buffer[8..16], &[0.0, 1.0, 0.0, 0.5, 0.1, 0.2, 0.3, 0.4]);
    }

    #[test]
    fn rejects_unknown_and_missing_uniforms() {
        let missing = EffectPass {
            shader: "color-matrix".into(),
            uniforms: HashMap::new(),
        };
        assert!(matches!(
            pack_effect_uniforms(&missing, 1, 1),
            Err(EffectsError::MissingUniform { .. })
        ));
        let unknown = EffectPass {
            shader: "nope".into(),
            uniforms: HashMap::new(),
        };
        assert!(matches!(
            pack_effect_uniforms(&unknown, 1, 1),
            Err(EffectsError::UnknownEffectShader { .. })
        ));
    }
}
