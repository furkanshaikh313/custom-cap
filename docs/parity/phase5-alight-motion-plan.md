# Alight Motion features: what to build next

**How this was made (2026-12-22).** The app (5.0.273) installs on a virtual phone but never gets past
its loading screen: this network cannot reach its server. So this plan uses Alight Motion's own
public feature lists, checked against our code by search. Nothing here was seen in the running app.
The app was not unpacked, and none of its assets, names for presets, or artwork are to be used.

Sources: Google Play listing (updated 2026-12-15), App Store listing, alightmotion.com, and a search
summary of its help article on parenting (the article itself could not be opened).

## Comparison

| Alight Motion says it has | Our editor today | Gap |
|---|---|---|
| Keyframes on all settings | Keyframes on most numeric and colour settings, graph editor | Small |
| Easing presets or your own curves | 6 presets, custom curves, saved presets | Small: no bounce, elastic, steps |
| Bookmarks | Yes | None |
| Blend modes, masks, chroma key | Yes | None known |
| Link parent and child layers, null objects | Nothing | **Missing** |
| Velocity-based motion blur | Nothing | **Missing** |
| Group layers, mask groups | Nothing | **Missing** |
| Cameras: pan, zoom, focus blur, fog | Nothing; layers are flat 2D | **Missing** |
| 160+ effect building blocks | Blur, glitch-type transitions, chroma key, colour tools, about 70 filters | **Large**: almost no motion or distortion effects |
| Edit vector graphics | Rectangle, ellipse, polygon, star with fill and stroke | **Large**: no pen, point editing or paths |
| Solid and gradient fill | Solid on shapes; gradients on project background only | Medium |
| Borders, shadows, strokes | Text outline and shadow; shape stroke | Medium: none on video, images, stickers |
| Copy a layer's style only | Copies layers and keyframes, not style | Small |
| Save favourite elements | Nothing | Medium |
| Custom fonts | Google and system fonts, no import | Small |
| Export MP4, GIF, PNG sequence, stills | MP4, WebM | Medium |
| Share project packages | Nothing found | Medium |

## Proposed order

### Phase 5: motion foundation
1. **Linked layers and null layers.** A layer can follow a parent's position, scale and rotation.
   Linking must not make it jump; loops are refused; deleting a parent keeps children in place. A
   null is an invisible controller that shows in the preview but never in the export.
2. **Motion blur.** Per layer, with an amount. Based on how fast the layer moves between frames, by
   averaging sub-frame positions. Still layers must cost nothing.
3. **More easing.** Bounce, elastic, overshoot and steps, usable from the graph editor.

Mostly in the editor's TypeScript code: parent transforms are combined before the renderer sees them.
Motion blur may need a small renderer change. Main risk: preview handles and snapping must also use
the combined position.

### Phase 6: motion and distortion effects
About 25 original effects, all keyframable. Move: shake, wiggle, swing, spin, pulse. Repeat: tile,
mirror, grid, radial copies. Distort: wave, ripple, twirl, bulge, pinch. Blur: directional, radial,
zoom. Stylise: glow, RGB split, pixelate, halftone, posterise, edges, grain, scan lines.
Mostly new GPU shaders; the build tools are already installed.

### Phase 7: shapes and styling
Gradient fill; border and shadow on any visual layer; line drawing on (stroke start and end); pen tool
with point editing; copy and paste style.

### Phase 8: groups, then camera
Groups that move, fade and take effects as one; mask groups; then 3D position and rotation with a
camera, focus blur and fog. The largest and riskiest work: the renderer takes a flat list of
layers and has no 3D transform, so both must change.

### Phase 9: saving and sharing
GIF and PNG-sequence export, still frames, font import, saved elements, project packages.

## Why this order
Linked layers, motion blur and easing affect every edit and need the least change to the renderer.
Effects are the biggest visible gap. Groups and camera come later because they change the renderer's
core and are safer once the rest is stable.

## Check later in the real app
How linking is presented, motion blur settings and defaults, the easing preset list, effect names and
controls, and camera controls. Until then our versions follow the behaviour described above, and must
not be described as matched to Alight Motion.
