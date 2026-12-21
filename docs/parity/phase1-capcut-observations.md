# CapCut observations: Phase 1 (2026-12-21)

CapCut desktop 9.5.0.4050 on this machine, scratch project "1221" (created for this review).
Observed through the UI only.

## What was visible
- Top tab bar: Media, Audio, Text, Stickers, Effects, Transitions, Captions, Filters, Adjustment, Templates…
- **Filters tab:** library is online-only; showed "No internet connection" with nothing listed.
- **Adjustment tab:** "Custom adjustment" item (adds an adjustment layer to its own timeline track,
  default length 3s), plus "Yours" and "LUT" categories.
- **Adjust inspector** for an adjustment layer: sub-tabs **Basic, HSL, Curves, Color wheel, Mask**,
  and a "Save as preset" button. Panel contents failed to load ("Network error").

## Blocked
CapCut couldn't reach its servers, so filter lists, adjustment sliders and the chroma key panel
couldn't be inspected. Re-run this review when CapCut is online. Until then, chroma key and
adjustment parameters below follow standard editor conventions and are marked **unverified**.

## Design decisions taken from this
- Adjustments are an effect we can stack on a clip; an adjustment-layer track (applies to every
  track under it) is a follow-up.
- Group adjustment controls as Basic / HSL / Curves / Color wheel; Phase 1 builds **Basic**.

## Re-check 2026-12-21 (CapCut 9.5.0.4050, clip Adjust panel now loads)

### Adjust (clip › Adjust)
| CapCut | Ours | Match |
|---|---|---|
| Sub-tabs Basic, HSL, Curves, Color wheel (Pro), Mask; "Save as preset", "Apply to all" | One Adjust effect with Basic-style sliders | Partial: no HSL, Curves, Color wheel, presets or apply-to-all yet |
| Basic › LUT: Name, Intensity, Protect skin tone | none | Missing |
| Basic › Color: Temp, Tint, Saturation | Temperature, Tint, Saturation, Vibrance | Yes (+ Vibrance) |
| Basic › Lightness: Exposure, Contrast, Highlight, Shadow, Whites, Blacks, Brilliance | Brightness, Exposure, Contrast, Highlights, Shadows | Partial: no Whites, Blacks, Brilliance |
| Basic › Effects: Sharpen, Clarity, Particles, Fade, Vignette | Sharpen, Grain, Fade, Vignette | Partial: no Clarity; Grain ≈ Particles |
| HSL: 8 colour swatches (red…magenta) + eyedropper; Hue, Saturation, Brightness per swatch | none | Missing |
| Curves: Luma curve + eyedropper (RGB channels below) | none | Missing |
| Every slider and section keyframable | Every Adjust slider keyframable | Yes |

### Chroma key (clip › Video › Remove BG)
| CapCut | Ours | Match |
|---|---|---|
| Lives under Remove BG next to Auto removal (Pro) and Custom removal | Separate "Chroma key" clip effect | Different placement |
| Color picker (eyedropper); sliders stay disabled until a colour is picked | Colour field, default green, sliders always on | Differs |
| Intensity (default 20), Shadow (0), Feather edge (0), Clean up edge (Pro, 0) | Intensity (30), Shadow (0), Edge feather (10), Spill removal (50) | Partial: defaults differ; Clean up edge vs Spill removal |
| Section keyframable | Each param keyframable | Yes |

### Filters, Transitions, Effects libraries
All three are online-only in CapCut and showed "No internet connection" again, so their item lists
could not be compared. As agreed, ours were filled out against the standard categories other editors
use instead (DaVinci Resolve's Video Transitions bins: Dissolve, Iris, Motion, Shape, Wipe; and
common film-look families: bleach bypass, cross process, two/three-strip, teal & orange, duotones).
All looks and transitions are original implementations; only generic industry names are shared.
- Transitions: 21 → 50 (Basic 4, Dissolve 4, Slide/Motion 11, Wipe 16, Iris 8, Shape 2, Camera 3, Effects 2).
- Filters: 32 → 69 (new Stylized group; more Film, Cinematic, Mono, Scenery, Portrait looks).

### Follow-up (same day): gaps built
Adjust Whites/Blacks/Brilliance/Clarity, HSL, Curves, Color wheel, LUT with skin protection, Save as
preset, Apply to all, and the picker-first chroma key with CapCut's defaults and Clean up edge are now
implemented. See FEATURE_SPEC "Adjust and chroma key gaps closed" for what still differs.

