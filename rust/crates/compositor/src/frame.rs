use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::BlendMode;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FrameDescriptor {
    pub width: u32,
    pub height: u32,
    pub clear: CanvasClearDescriptor,
    pub items: Vec<FrameItemDescriptor>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanvasClearDescriptor {
    pub color: [f32; 4],
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum FrameItemDescriptor {
    Layer(LayerDescriptor),
    // `rename_all` on the enum only renames variant tags; fields need their own rule.
    #[serde(rename_all = "camelCase")]
    SceneEffect {
        effect_pass_groups: Vec<Vec<EffectPassDescriptor>>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayerDescriptor {
    pub texture_id: String,
    pub transform: QuadTransformDescriptor,
    pub opacity: f32,
    pub blend_mode: BlendMode,
    #[serde(default)]
    pub effect_pass_groups: Vec<Vec<EffectPassDescriptor>>,
    pub mask: Option<LayerMaskDescriptor>,
    /// Effects that follow the masked shape, such as a border or shadow.
    #[serde(default)]
    pub after_mask_pass_groups: Vec<Vec<EffectPassDescriptor>>,
    #[serde(default)]
    pub motion_blur: Option<MotionBlurDescriptor>,
    /// Set on groups: the layers to draw as this layer's picture, instead of `texture_id`.
    #[serde(default)]
    pub content: Option<LayerContentDescriptor>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayerContentDescriptor {
    pub items: Vec<FrameItemDescriptor>,
    pub matte: Option<LayerMatteDescriptor>,
}

/// Layers whose combined shape cuts the rest of a group.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayerMatteDescriptor {
    pub items: Vec<FrameItemDescriptor>,
    pub inverted: bool,
}

/// Where a moving layer passes through while the shutter is open.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MotionBlurDescriptor {
    pub samples: Vec<QuadTransformDescriptor>,
    pub stage: MotionBlurStage,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MotionBlurStage {
    /// Samples place the layer's own texture. Nothing is cropped at the canvas edge.
    Source,
    /// Samples place the finished layer (after effects and mask), as whole-canvas quads.
    Layer,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuadTransformDescriptor {
    pub center_x: f32,
    pub center_y: f32,
    pub width: f32,
    pub height: f32,
    pub rotation_degrees: f32,
    pub flip_x: bool,
    pub flip_y: bool,
    /// Used instead of the fields above for layers in perspective. Maps a canvas
    /// pixel to a place on the texture (0 to 1), row by row. The third result is
    /// positive in front of the camera; the first two have to be divided by it.
    #[serde(default)]
    pub matrix: Option<[f32; 9]>,
}

impl QuadTransformDescriptor {
    /// The canvas-to-texture matrix as padded rows, the way the shaders read it.
    pub fn canvas_to_texture(&self) -> [[f32; 4]; 3] {
        if let Some(m) = &self.matrix {
            return [
                [m[0], m[1], m[2], 0.0],
                [m[3], m[4], m[5], 0.0],
                [m[6], m[7], m[8], 0.0],
            ];
        }
        let (sin, cos) = self.rotation_degrees.to_radians().sin_cos();
        let per_pixel = |size: f32, flip: bool| {
            let scale = 1.0 / size.max(1e-6);
            if flip { -scale } else { scale }
        };
        let x = per_pixel(self.width, self.flip_x);
        let y = per_pixel(self.height, self.flip_y);
        [
            [
                x * cos,
                x * sin,
                0.5 - x * (self.center_x * cos + self.center_y * sin),
                0.0,
            ],
            [
                -y * sin,
                y * cos,
                0.5 - y * (self.center_y * cos - self.center_x * sin),
                0.0,
            ],
            [0.0, 0.0, 1.0, 0.0],
        ]
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayerMaskDescriptor {
    pub texture_id: String,
    pub feather: f32,
    pub inverted: bool,
    /// Where the mask's texture goes. Without it the texture covers the canvas.
    #[serde(default)]
    pub transform: Option<QuadTransformDescriptor>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectPassDescriptor {
    pub shader: String,
    pub uniforms: HashMap<String, EffectUniformValueDescriptor>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum EffectUniformValueDescriptor {
    Number(f32),
    Vector(Vec<f32>),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CanvasTextureDescriptor {
    pub id: String,
    pub width: u32,
    pub height: u32,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn quad(rotation_degrees: f32, flip_x: bool) -> QuadTransformDescriptor {
        QuadTransformDescriptor {
            center_x: 300.0,
            center_y: 200.0,
            width: 100.0,
            height: 50.0,
            rotation_degrees,
            flip_x,
            flip_y: false,
            matrix: None,
        }
    }

    fn place(quad: &QuadTransformDescriptor, x: f32, y: f32) -> (f32, f32) {
        let [u, v, w] = quad
            .canvas_to_texture()
            .map(|row| row[0] * x + row[1] * y + row[2]);
        (u / w, v / w)
    }

    fn assert_close(actual: (f32, f32), expected: (f32, f32)) {
        assert!(
            (actual.0 - expected.0).abs() < 1e-3 && (actual.1 - expected.1).abs() < 1e-3,
            "{actual:?} is not {expected:?}"
        );
    }

    #[test]
    fn upright_quad_maps_corners() {
        assert_close(place(&quad(0.0, false), 250.0, 175.0), (0.0, 0.0));
        assert_close(place(&quad(0.0, false), 350.0, 225.0), (1.0, 1.0));
        assert_close(place(&quad(0.0, true), 250.0, 175.0), (1.0, 0.0));
    }

    #[test]
    fn turned_quad_maps_its_right_edge_down() {
        // A quarter turn clockwise puts the right edge at the bottom.
        assert_close(place(&quad(90.0, false), 300.0, 250.0), (1.0, 0.5));
    }
}
