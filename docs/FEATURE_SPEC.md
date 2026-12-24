# Feature Parity Spec: opencut-classic → CapCut-level editing

Base: `opencut-classic/` (MIT, commit cf5e79e9). Architecture: Next.js UI shell in `apps/web`,
GPU logic in Rust/WGSL (`rust/crates/{compositor,effects,masks,gpu,time}`) compiled to WASM.

## Ground rules
- **Functional parity, original implementation.** We match what CapCut lets a user *do*
  (controls, parameters, workflows, results), verified by using CapCut side by side.
- CapCut's install files are never opened, decompiled or copied.
- **No CapCut assets.** Its templates, effect presets, stickers, fonts and music library are
  ByteDance's or licensed to them. Our library is made in-house or sourced from CC0 / openly
  licensed collections (with a license manifest per asset).
- Our own name, icons and visual design. Layout conventions (panel placement, timeline
  behaviour) can follow standard editor patterns.

## Gap analysis (what classic already has)

| Feature | Status in classic | Where |
|---|---|---|
| Keyframe animation | **Exists**: keyframes, bezier curves, effect-param keyframes | `apps/web/src/animation`, `commands/timeline/element/keyframes` |
| Blend modes | **Exists in engine**: 17 modes (normal…luminosity) | `rust/crates/compositor/src/blend_mode.rs` |
| Masks | **Exists**: rectangle, ellipse, heart, star, diamond, split, cinematic bars, text, custom points, feather, invert | `apps/web/src/masks`, `rust/crates/masks` |
| Speed | **Partial**: constant rate + maintain pitch. **No speed curves** | `apps/web/src/retime` |
| Effects | **Minimal**: blur only, but a multi-pass WGSL pipeline is ready | `apps/web/src/effects`, `rust/crates/effects` |
| Filters (color LUT looks) | **Missing** | — |
| Transitions | **Missing** | — |
| Chroma key | **Missing** | — |
| Stickers | **Partial**: shapes, flags, logos only | `apps/web/src/stickers/providers` |
| Music / SFX | **Partial**: Freesound search | `apps/web/src/sounds` |
| Templates | **Missing** | — |
| Beat sync | **Missing** | — |
| Audio cleanup / noise reduction | **Missing** | — |

## Build phases

### Phase 1: Visual engine (GPU, extends existing pipeline)
1. Chroma key shader: key colour picker, intensity, edge feather, spill suppression.
2. Filters: 3D LUT shader + adjustment params (brightness, contrast, saturation, temperature,
   tint, highlights, shadows, vignette, sharpen, grain). Ship ~40 original LUT looks.
3. Effects: ~30 shader effects (glitch, RGB split, shake, zoom blur, VHS, film grain, light leak,
   mirror, pixelate, edge glow, …), all keyframeable through the existing param channels.
4. Transitions: new timeline entity between adjacent clips + two-input shader pass
   (dissolve, fade-to-black/white, slide/push/wipe ×4 dirs, zoom, spin, blur, glitch, …).
5. Expose blend modes + opacity in the properties panel (engine already supports them).

### Phase 2: Motion
6. Speed curves: bezier rate curve over clip time (presets: montage, hero, bullet, jump cut,
   flash in/out + custom), with duration recompute and audio pitch handling.
7. Keyframe UX parity pass: per-property keyframe buttons, ease presets, graph editor checks.

### Phase 3: Audio
8. Beat detection (onset/tempo in Rust → WASM), beat markers on audio clips,
   "snap cuts to beats" and auto-place clips on beats.
9. Noise reduction (RNNoise-style or spectral gating, in Rust/WASM), loudness normalisation,
   voice enhance EQ preset, audio fades. (Built in TypeScript in a worker instead; see the log.)

### Phase 4: Library and templates
10. Asset library service: manifest format, categories, search, previews, license tracking.
11. Stickers (animated Lottie/APNG), music + SFX packs (CC0 / licensed by us).
12. Templates: project-fragment format with replaceable media slots, text slots, built-in
    effects/transitions/timing; template browser and "use template" flow.

## Verification against CapCut
For each feature: record CapCut's controls, parameter ranges and behaviour by using it on this
machine (screenshots + notes in `parity/<feature>.md`), then check ours against that list.

## Progress log

### 2026-12-21: Phase 1, part 1 (branch `feat/phase1-visual-effects` in opencut-classic, uncommitted)
- Done: generic shader table in `rust/crates/effects` (any shader, up to 16 packed params).
- Done: **Chroma key** (key colour, intensity, shadow, edge feather, spill removal). Works per clip;
  as a standalone effect layer it has no alpha to cut (needs to live in the clip's Video panel, like CapCut).
- Done: **Adjust** (13 sliders: brightness, contrast, saturation, exposure, temperature, tint,
  highlights, shadows, vibrance, vignette, sharpen, fade, grain) in the new Adjustment tab.
- Done: **32 original filter looks** in 8 groups with an intensity slider, in the new Filters tab.
- Fixed upstream bug: `SceneEffect` frame descriptor field naming (local WASM builds failed).
- Open: eyedropper for the key colour; chroma key in the clip inspector instead of the Effects list;
  HSL / Curves / Color wheel; true 3D-LUT import; transitions; effect pack; blend-mode UI.
- Open: CapCut parameter parity unverified (CapCut was offline, see `parity/`).

### 2026-12-21: Phase 1, part 2: transitions (same branch, uncommitted)
- Done: 22 original transitions in 5 groups (Basic, Slide, Wipe, Camera, Effects): dissolve,
  fade to black/white, blur, push ×4, slide ×2, wipe ×5, circle open, zoom in/out, spin, glitch, flash.
- Model: stored on the incoming clip (`transitionIn: { type, duration }`), centred on the cut,
  clamped to half of either clip. Clips hold their edge frame during the overhang.
- UI: Transitions tab (click adds at the selected clip's cut, else the cut nearest the playhead;
  hover previews animate), ⇄ marker on the timeline, Transition tab in the clip inspector
  (type + duration slider). Splitting a clip drops the transition from the right half.
- Rendering reuses per-clip opacity/transform/effect passes plus 4 new shaders
  (color-fade, transition-wipe, transition-iris, glitch); exports use the same path.
- Open: use real source handles instead of held frames; drag-and-drop a transition onto a cut;
  timeline marker sized to the transition length; CapCut parity check of names/defaults.

### 2026-12-21: Phase 2, part 1: speed curves
- Done: **speed curves** in the Speed inspector (Normal / Curve modes). 8 original presets
  (Montage, Hero, Bullet, Jump Cut, Flash In, Flash Out, Ramp Up, Ramp Down), None and Custom.
- Curve editor: drag points (speed 0.1x-10x on a log scale, snaps to 1x), double-click to add or
  remove points, live playhead line, duration and average speed readout; ∿ badge on the clip.
- Model: `retime.curve = { points: [{x, rate}], sourceSpan, preset? }`; `x` is position in the
  visible source footage. Monotone cubic in log2(speed); time mapping integrates 1/speed through a
  1024-step lookup table. `retime.rate` holds the average speed.
- Video frames, audio playback, audio export and waveforms all follow the curve (curved audio
  changes pitch with speed). Split cuts the curve; trimming stretches it over the new footage.
- Slowing a clip now pushes the clips after it on the same track instead of overlapping them
  (upstream left them overlapping, even for constant speed).
- Also fixed: a few Phase 1 transition types that failed the stricter local `MediaTime` typing.
- Verified in the browser with a burned-in timestamp clip: frames at 0.75s / 10.05s / 15s / 19.9s
  of a Bullet curve showed the expected source frames; split, undo/redo and point dragging work.
- Open: curve-aware filmstrip thumbnails; keeping pitch on curves; audio checked only by unit tests,
  not by ear; keyframe UX (rest of Phase 2); CapCut parity check of preset shapes.

### 2026-12-21: Phase 2, part 2: keyframe controls
- Upstream already had per-property keyframe toggles, timeline keyframe diamonds (drag, select,
  box-select), a bezier graph editor and ease presets. Added the missing CapCut-style controls:
- **Clip effect keyframes**: every filter, Adjust and chroma key slider gets a keyframe toggle;
  edits at the playhead write keyframes once a parameter is animated (the engine already supported
  effect-param animation; the inspector didn't expose it).
- **◀ ◆ ▶ keyframe navigator** at the top of Transform, Blending and Audio, and on each clip effect:
  jump to the previous/next keyframe, or key all of that panel's properties at once.
- **Shortcuts**: Alt+K keys (or un-keys) all properties of the selected clips at the playhead;
  Alt+J / Alt+L jump to the previous / next keyframe. (Alt+arrows were avoided: browser back/forward.)
- Fixed upstream bug: saved keybindings hid default shortcuts for newly added actions.
- Verified in the browser: one-click keying of 5 transform properties, prev/next jumps, Scale X
  and Adjust brightness keyframes render, shortcuts work, toggle-off + single undo restore.
- Open: keyframes for masks and text style panels' navigator check; CapCut parity check of
  keyframe ease names; keyframe copy/paste between clips.

### 2026-12-21: Phase 2, part 3: keyframe parity fixes after the CapCut check
Black-box notes: `docs/parity/phase2-keyframes-capcut-observations.md`.
- **Section ◆ fills in like CapCut**: when only some properties are keyed at the playhead it keys
  the rest; only a fully keyed section is cleared.
- **Sections**: a tab whose params share another dotted prefix (Text tab's `background.*`) gets its
  own section header and ◆. Transform / Blending / Audio tabs and each clip effect were already one
  section each, which matches CapCut's Transform / Blend / Adjust sections.
- **‹ ◆ › on every property row**, jumping between that property's own keyframes.
- **Right-click a timeline keyframe**: Ease in, Ease out, Easing (in-out), Linear (current one is
  ticked), Show all presets (opens the graph editor), Copy, Paste, Delete. Copy/paste reuses the
  existing keyframe clipboard (Ctrl+C / Ctrl+V), which pastes at the playhead.
- Verified in the browser: partial fill-in then clear, per-row jumps (1 s / 2 s), Ease in writes a
  bezier segment, copy at 1 s → paste at 0.5 s for 6 keyframes, undo, Show all presets opens.
- Not checked: Text tab's Background section visually (no text clip in the test project).

### 2026-12-21: Phase 1 re-check and library expansion
CapCut re-check notes: `docs/parity/phase1-capcut-observations.md` (clip Adjust and chroma key
panels now load; Filters/Transitions/Effects libraries are still online-only and unavailable).
- **Transitions 21 → 50**, grouped like DaVinci Resolve's bins: Dissolve (additive, non-additive,
  luma fade, dither), Slide/Motion (slide up/down, split, whip left/right), Wipe (barn door ×2, clock,
  radial, spiral, venetian/vertical blinds, band, checkerboard, X, random blocks), Iris (box, diamond,
  cross, oval, triangle, pentagon, hexagon, circle), Shape (star, heart). One new WGSL shader,
  `transition-shape`, draws every mask; it is validated by the Rust shader test.
- **Filters 32 → 69**: bleach bypass, cross process, two-strip, three-strip, matte, expired,
  blockbuster, day for night, moody, western, neo green, arctic, super 8, selenium, ink, high key,
  duotones, infrared, negative and more. Original recipes.
- Verified in the browser at mid-transition: hexagon, triangle, heart, star, clock, spiral, blinds,
  checkerboard, split, whip, luma fade, random blocks, radial, additive dissolve, band wipe; filters
  duotone blue, bleach bypass, negative, day for night, two-strip.
- Gaps found against CapCut (not built yet): Adjust HSL, Curves, Color wheel, LUT + skin-tone
  protect, Whites/Blacks/Brilliance/Clarity sliders, Save as preset / Apply to all; chroma key
  eyedropper workflow, defaults (Intensity 20, Feather 0) and "Clean up edge".
- Build note: the WASM build needs Rust 1.88 (`RUSTUP_TOOLCHAIN=1.88.0-x86_64-pc-windows-msvc`), and
  the built `rust/wasm/pkg` files must be copied into the installed `opencut-wasm` package.

### 2026-12-21: Adjust and chroma key gaps closed
Built from the gaps the Phase 1 CapCut re-check found:
- **Adjust** gains Whites, Blacks, Brilliance and Clarity, and its sliders follow CapCut's order
  (Color, Lightness, Effects). Existing projects keep their values (params are matched by name).
- **HSL** (new adjustment): 8 colour swatches (red to magenta) with Hue, Saturation and Brightness
  each, keyframable, plus an eyedropper that selects the nearest swatch.
- **Curves** (new adjustment): Luma, Red, Green and Blue curves. Click to add a point, drag to move,
  double-click or right-click to remove; an eyedropper adds a point at the picked colour. Curves are
  smooth monotone splines sampled to 15 points per channel for the shader.
- **Color wheel** (new adjustment): Shadows, Midtones, Highlights and Offset wheels with a puck,
  a brightness slider and RGB readouts, plus Intensity. Lift/gamma/gain/offset maths.
- **LUT** (new adjustment): import any 3D `.cube` file (resampled to 17^3 and stored in the project),
  Intensity, and Protect skin tone. LUT tables are passed to the shader as uniforms, so shaders can
  now declare their own uniform capacity (`param_vec4s`) instead of the fixed 16 floats.
- **Save as preset / Apply to all**: saves every adjustment effect on the clip as a named preset
  (stored in the browser) and applies presets or the current look to every clip.
- **Chroma key** now works like CapCut's: nothing is keyed until a colour is picked with the
  eyedropper (the clip is shown un-keyed while picking), the sliders stay disabled until then,
  defaults are Intensity 20 and Feather edge 0, and there is a new Clean up edge slider. Spill
  removal is kept as an extra.

Still different from CapCut: these live as separate effects in the Adjustment library rather than
as tabs inside one Adjust panel, presets are not yet listed in the Adjustment library, and LUTs must
be imported (no bundled LUT list). The screen eyedropper uses the browser's EyeDropper API; where
that is missing it falls back to a colour dialog.

### 2026-12-21: Phase 3: audio (beats, cleanup, fades)
CapCut notes: `docs/parity/phase3-audio-capcut-observations.md`.
- **Auto mark beats** (timeline toolbar, music note): None / Beats 1 (first beat of each bar) /
  Beats 2 (every beat), on audio clips and videos with sound. Tempo comes from band-wise onset
  strength and autocorrelation; each beat snaps to the nearest hit; bar starts prefer the kick and a
  snare on beats 2 and 4. Markers are drawn on the clip's top edge, follow trims and speed changes,
  and are snap points.
- **Audio panel** gains Fade in, Fade out, Normalize loudness (-14 LUFS, BS.1770), Enhance voice
  (+ Intensity, default 75) and Reduce noise (spectral gating with a learned noise floor).
- Cleanup runs in a worker and is cached per source and settings; playback and export both use it.
- Code: `apps/web/src/audio-tools/` (beats, cleanup, filters, fft, fades, worker), with 18 unit tests.

Still different from CapCut: the beat at 0 s is not marked, Fill channel and Voice changer are not
built, and AI tools (Isolate voice, Audio translator, Transcript) are left out on purpose.

Hands-on test of Phase 3 (same day): snapping to beats (playhead and clip moves), markers after
trims and speed changes, undo, None, video clips, and four real exports decoded back all checked
out. It found one bug, now fixed: the peak safety limit turned whole clips down, making Enhance
voice about 9 dB quieter and stopping Normalize loudness from reaching its target. Replaced with a
look-ahead limiter; Enhance voice now keeps loudness (LUFS) and no longer lifts hiss in pauses.


### 2026-12-21: Phase 4: library and templates
CapCut notes: `docs/parity/phase4-library-capcut-observations.md`. CapCut's own online libraries
were unreachable from this computer, so its panels and flows were matched, not its content.
- **Audio library** (Audio tab): Music / Sound effects / Yours / Copyright, search, 24 categories,
  preview, favourites, add at playhead. Tracks come from Openverse: only CC0, CC BY and Public
  Domain. Each clip keeps its credit and Copyright lists them with "Copy credits". An Openverse key
  (`OPENVERSE_CLIENT_ID/SECRET`) is optional but lifts the small anonymous daily limit.
- **Emoji stickers**: about 1,770 Noto Emoji (Apache 2.0) in 11 sections, with search. Emoji start
  at 35% of the frame. Fixed the sticker provider registration, which had left the panel empty.
- **Templates** tab: 20 original templates in 8 categories, with favourites and search. Slots are
  filled from the device or the project, and text is editable. Applying gives one undoable step:
  - cover-scaled clips with a filter, keyframed move and transitions;
  - animated text;
  - the canvas switches to the template's shape on an empty timeline.
- **Text styles**: 25 presets in the Text tab. Text gains Outline and Shadow settings, drawn in
  preview and export.
- Code: `apps/web/src/library/audio/`, `app/api/library/audio/`, `stickers/providers/emoji*`,
  `templates/`, `text/presets.ts`, `text/outline-shadow.ts`; 9 new unit tests.

Still different from CapCut: much smaller catalogues, no template preview videos or "Edit template"
mode, and no GIPHY, animated stickers, word-art effects or animated text templates.

### 2026-12-22: Phase 5, motion foundation
Planned from Alight Motion's public feature list (`docs/parity/phase5-alight-motion-plan.md`). The
app itself could not be opened, so nothing here has been compared with it.
- **Linked layers**: Transform tab > Link > Follow layer. A layer follows another's position, scale
  and rotation. Its own values and keyframes are left alone: the link stores where the parent was
  (`bind`) and only adds the parent's movement since. Linking, unlinking and deleting the parent never
  move the layer; loops are not offered. Copies follow the copied parent, or the original if it was
  not copied. After a split, followers carry on with the second half (`continuesInto`).
- **Null layers**: an invisible controller (Stickers > Shapes > Null, or "Link to a new null" for one
  or several selected layers). Shown while editing; left out of exports, snapshots and thumbnails.
- **Motion blur**: per layer, 0-100 (100 = shutter open for the whole frame). Averages 4-64 poses
  across the shutter on the GPU (`motion_blur.wgsl`), including movement from parents and
  transitions. Layers that move less than half a pixel are drawn as before. With a mask or chroma key
  the blur is applied after them, so parts beyond the canvas edge are not blurred in.
- **Eases**: Bounce, Elastic, Overshoot and Steps in the graph editor, each with one slider. Splitting
  a clip partway through one redraws it with plain keyframes.
- Layers have no skew: a turned child of an unevenly stretched parent keeps its shape.
- Fixed on the way: preview handles were one step behind after the playhead moved.
- Verified in the browser: drag, rotate and scale of a linked layer; delete, copy, split, trim and undo;
  blur on shapes, text, masked and keyed layers; a 4 s export matching the preview without the null.
  Not checked in the browser: motion blur during a transition, or on a video clip.
- The GPU engine changed: rebuild and copy the WASM package (see the build note above).

### 2026-12-22: Phase 6, motion and distortion effects
27 original effects in the Effects panel, grouped. Not compared with Alight Motion (see Phase 5).
- **Move**: Shake, Wiggle, Swing, Spin, Pulse. **Repeat**: Tile, Grid, Mirror, Kaleidoscope, Radial
  copies, Stepped copies. **Distort**: Wave, Ripple, Twirl, Bulge, Pinch. **Blur**: Directional, Spin,
  Zoom. **Stylise**: Glow, RGB split, Pixelate, Halftone, Posterize, Edges, Grain, Scan lines.
- Use them on a clip (every setting can be keyframed) or on their own track, where they affect
  everything below (settings there cannot be keyframed yet).
- On a clip, Move effects change the layer's placement (`motion` in the definition), so masks move along
  and motion blur sees them. They run before the clip's other effects whatever the list order. Layers
  linked to a shaking layer do not shake with it.
- The rest are four shaders with modes: `warp`, `streak`, `stylise`, `glow`. They get the layer's place
  and size, so a twirl centres on the layer. If the picture fills the frame its edges are mirrored
  instead of showing black. Lengths are in pixels of a 1080p frame.
- "Speed" is added up over time (`effects/timing.ts`), so keyframing it never makes an effect jump.
  Splitting a clip stores how far each effect had got (`carry`), so the second half carries on.
- Every shader can now read the picture from before the effect's first pass (bind group 2).
- Thumbnails of moving effects play on hover.
- Fixed on the way: Blur drew dark fringes round transparent layers, and a Blur of 0 on a clip gave the
  GPU an empty list of passes.
- Verified in the browser: every effect on a transparent layer, a set of them on a video clip, splits,
  keyframed speed, a mask with Shake, effects on their own track, and an export matching the preview.
- Known: a video can show a neighbouring frame at the same time depending on where the playhead came from.
  Fixed in Phase 9.
- The GPU engine changed: rebuild and copy the WASM package (see the build note above).

### 2026-12-22: Phase 7, shapes and styling
Original work; not compared with Alight Motion (see Phase 5).
- **Shapes**: every shape supplies an outline of curves (`graphics/outline.ts`) and shares one painter
  (`graphics/shape-style.ts`). Fill is solid, linear, radial or none. The stroke has start, end and
  offset (keyframe Line end from 0 to 100 and it draws itself), dashes, and round or flat ends.
  Shapes are drawn at the size they are shown, so large ones are sharp. Old projects keep their look.
- **Border, Shadow and Gradient** are effects in a new Style group, so they work on text, photos, video,
  stickers and shapes and can be keyframed. Text clips now have an Effects tab. On a masked layer the
  border and shadow follow the mask (`afterMask`, `after_mask_pass_groups` in the engine), and a wipe
  hides them with the layer. Shaders: `spread` grows a silhouette in halving steps, `layer_style` paints.
- **Pen tool**: button under the preview. Click for corners, drag for curves, click the first point to
  close, Enter or Escape to finish. "Edit points" in the Graphic tab moves points and handles (Alt breaks
  a handle pair), double-click swaps corner and curve, a click on the line adds a point, Delete removes
  one. Each edit is one undo step. A path is a normal shape (`path`), so all fills and strokes apply.
- **Copy and paste style** (Ctrl+Alt+C, Ctrl+Alt+V, or the clip menu): fill, stroke, text look, opacity,
  blend mode, effects and their keyframes, onto one or several layers in one undo step. The target's
  effects are replaced. Content, position, timing, masks and motion blur stay as they are.
- Limits: an outside stroke is still cut off where a shape touches its box, as before (the Border effect
  is not). A path cannot morph over time. Editing points recentres the layer only when its position is
  not keyframed or linked.
- Verified in the browser: drawing, closing and editing on a rotated and stretched path, undo, each fill
  and stroke option, each style on text, photo, shape and masked photo, motion blur with a masked border,
  a wipe, and exports matching the preview. Not checked: borders on stickers or on a video clip.
- The GPU engine changed: rebuild and copy the WASM package (see the build note above).

### 2026-12-22: Phase 8, groups and camera
Original work; not compared with Alight Motion (see Phase 5).
- **Groups** (Ctrl+G, Ctrl+Shift+G, the clip menu or the Graphic tab): the layers become one clip that
  moves, fades, trims, splits and takes effects and masks as one. Double-click to work inside, with a bar
  above the timeline to step back out. Groups can hold groups, sound and cameras. Undo opens the group
  the change was made in. While a group is open `scenes.getActiveScene()` is the group's timeline;
  use `getRootScene()` for anything about the whole scene (`groups/`).
- **Mask groups**: the group's "Top layer" setting shows the other layers inside its shape, or cuts it out.
- **3D**: Depth, Tilt and Turn in the Transform tab, all with keyframes, in true perspective. Nearer
  layers cover farther ones; effect layers keep their place in the track order. "Ignore camera" pins a
  layer to the screen (`scene3d/`).
- **Camera** (button under the preview): position, depth, angles, zoom, rotating around the scene, focus
  blur and fog, all with keyframes except what it rotates around. A new camera changes nothing.
- Limits: a group is one flat picture, cut at the canvas edge, also when it is turned or moved. Layers
  do not cut through each other. Ungrouping drops the group's own effects, masks, opacity, 3D and keyframes
  (a notice says so). Layers that follow another take its position, size and turn, but not its depth.
  Effects work on the finished flat image, so they do not tilt with the layer. Bookmarks are off inside
  groups. Handles for masks, pen points and typing on the canvas do not follow perspective.
- Verified in the browser: grouping, nesting, ungrouping, splitting and trimming without a change in the
  picture, both mask modes, undo across groups, group sound in an export to the right moment, removing
  media used in a group, masks, text, strokes and motion blur in depth, dragging in depth, camera
  keyframes, and an export matching the preview. Not checked: the size and turn handles in depth, stickers
  in depth, and how fast many layers play.
- Fixed after Phase 8 (older bug): undoing the removal of a media file could lose the file. Removing now
  only marks it (`removedAt`); the file is deleted when the project next loads, or sooner when an import
  needs the space, in which case undo says the file is gone. Opening a project clears the undo history.
- The GPU engine changed: rebuild and copy the WASM package (see the build note above).

### 2026-12-22: Phase 9, saving and sharing
Original work; not compared with Alight Motion (see Phase 5).
- **Export formats** (Export menu): animated GIF, PNG sequence in a zip, and a still of the current frame,
  next to MP4 and WebM. Size, frame rate, transparent background and looping where they apply. The GIF
  encoder and zip writer are our own (`export/gif/`, `utils/zip.ts`). Transparency is read by drawing
  the frame a second time through the `alpha-view` shader, as the output canvas can't hold it.
- **Fonts**: import TTF, OTF, WOFF or WOFF2 under "My fonts" in the font picker, and star favorites. The Text
  tab now uses the picker. Fonts are kept in this browser (`fonts/custom-fonts.ts`).
- **Saved elements**: "Save to library" in the clip menu, or the Saved tab. One or more clips with their
  media, for use in any project. Inserting is one undo step; deleting has an Undo (`saved-elements/`).
- **Project files**: "Save as file" makes a `.customcap` with the project, its media and imported fonts;
  "Open file" on the projects page adds it as a new project. Older versions are upgraded while opening
  (`project/project-file.ts`). Missing media is reported when saving.
- Fixed on the way (older bugs): video frames could go stale, in the preview and in exports, because a
  reused canvas passed for an unchanged picture, and two clips of one video at the same moment showed each
  other's frames. Each simultaneous clip now has its own reader (`services/video-cache/`), and renders
  take turns. The preview no longer keeps showing the last exported frame. A stored record's own `id`
  could override its key and overwrite another project.
- Fixed after Phase 9 (older bug, also in upstream): projects from older versions were never upgraded when
  the app starts. Each is now upgraded in memory and stored in one go, and old data is cleared only after
  that. One that can't be upgraded is left as it was: it stays in the list and says so when opened.
  Checked in the browser with made-up projects of versions 0, 1, 3 and 30, not with real old ones.
- Limits: GIF has 256 colours a frame and only on or off transparency. A zip or project file stops at 4 GB.
- Verified in the browser: all five formats, frames against the source video, transparency, scrubbing
  during an export, font import and reload, saving and inserting elements across projects, and saving and
  opening a project file, also a damaged one. Not checked: cancelling an image export, removing a font,
  renaming a saved element, saving a sound on its own, WOFF2, and very large files.
- The GPU engine changed: rebuild and copy the WASM package (see the build note above).

### 2026-12-23: Editor API
- Programs on this computer can work on the open project, live in the browser tab: 80 commands for media, clips,
  text, shapes, effects, masks, transitions, keyframes, speed, groups, camera, audio, captions, scenes,
  projects, still frames and exports. Off until the plug button at the top turns it on. Guide:
  `docs/EDITOR_API.md`; code: `editor-api/`, `app/api/editor/`, `scripts/editor.ts`.
- A batch of commands is one undo step, and is taken back as a whole if part of it fails.
- Fixed on the way (older bug): redo gave added clips, halves of splits and tracks new ids, so later steps in the
  history could no longer find them. Redo now brings back exactly what was there.
- Verified in the browser: every command against a test project, refusals, taking back failed batches,
  noticing and undoing an edit made by hand, a second tab taking over, reloads and cancelled exports. Not
  checked: production builds, very large files, and other browsers than the built-in Chromium one.

### 2026-12-24: Editor fixes (timeline, library, sound)

- **Zoom:** the timeline zooms out until at least 10 minutes fit. New projects still open at the old "all of it" zoom.
- **Scrubbing:** only what shows the playhead redraws, where the whole editor did before. While scrubbing, videos show small copies of the frames around the playhead (`services/video-cache/scrub-frames.ts`); the full frame comes on release. In development, with a 1080x1080 60 fps video: page 12-23 fps before, 50-60 after; pictures from about 4 to 48 a second. React Scan (the purple boxes) is gone.
- **Clips** can be dragged from anywhere on them. Volume has a small round handle at the start of the clip instead of a band across all of it.
- **Library:** the first tracks of each category come with the app (`library/audio/included.json`), so they open at once and don't count for Openverse's daily limit. Impact, Pop, Nature and Typing aren't in there yet: the limit was reached. `bun scripts/update-audio-library.ts` adds what is missing. Without Redis, development no longer waits 4 seconds for each search.
- **Sound:** no more holes at cuts and after starting. Decoders give silence for the first moments after a jump, so they get a run-up; pieces meet on whole samples; 5 seconds are ready ahead; and only edits that change the sound restart it. Checked by recording a test tone across a cut, with the page frozen 300 ms at a time.
- Files imported while a project is still loading no longer disappear from the list.
