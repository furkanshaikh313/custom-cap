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
