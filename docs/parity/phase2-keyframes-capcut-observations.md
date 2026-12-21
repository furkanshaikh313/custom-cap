# Phase 2 — Keyframe controls vs CapCut (black-box UI observation)

Observed 2026-12-21 in CapCut desktop 9.5.0.4050, scratch project "1221",
clip `test-media/timecode.mp4` (6 s). UI observation only; no CapCut files opened.

## What CapCut does

| # | Check | CapCut 9.5 behaviour | Ours (commit 03bbd522) | Match |
|---|-------|----------------------|------------------------|-------|
| 1 | Section keyframe button | Each section header (Transform, Blend, Adjust sections) has `‹ ◇ ›`. Clicking the Transform ◇ keyed Scale, Position and Rotate together; Blend (a separate section) was not keyed. | "Keyframes" row ◀ ◆ ▶ keys every keyframable property in the Basic/params tab at once (transform + opacity + volume…). | Partial: ours is one group per tab, CapCut is one group per section. |
| 1b | Clicking it again | With all section props keyed at the playhead → removes them all. If only some keyed → keys the rest (header diamond went from half to full). | remove-if-any-keyed, else add-all. | **Differs** when partly keyed: CapCut fills in, ours removes. |
| 1c | Per-property buttons | Every row has its own `‹ ◇ ›` at the right edge. | Per-property toggle diamond; no per-row prev/next arrows. | Partial |
| 2 | Edit between keys | Once a property has any keyframe, changing it at a new time auto-creates a keyframe (Scale 100→200 at 3 s created one; only Scale, not the whole section). | Same (editing auto-keys that property only). | Yes |
| 3 | Prev / next | `‹` and `›` beside every diamond; jump the playhead to the adjacent keyframe of that section/property (3 s → 0 s). Greyed when none. | ◀ ▶ in the Keyframes row + Alt+J / Alt+L; disabled at ends. | Yes (placement differs) |
| 4 | What can be keyed | Transform (scale, position, rotate), Blend, and every Adjust slider incl. LUT intensity, temp, tint, saturation, exposure, contrast, highlight, shadow… | Transform, opacity, volume, and every clip-effect param (Adjust, chroma key, filters…). | Yes for what we have; masks not yet checked on either side. |
| 5 | Easing | Right-click a keyframe on the timeline: **Ease in, Ease out, Easing, Linear** (Linear ticked by default), **Show all presets** (online "Preset curves" panel — failed with a network error here). | Bezier graph popover with ease presets + custom presets; opened from the keyframe, not a right-click menu with these four names. | **Differs** in entry point and names. |
| 6 | Timeline display | Diamonds drawn on the selected clip itself; selected/at-playhead diamond turns cyan. | Diamonds on the clip, draggable, box-select. | Yes |
| 6b | Copy / delete | Right-click menu: **Copy (Ctrl+C)**, **Delete (Backspace)**. | Ctrl+C / Ctrl+V existed; now also in a right-click menu. | Yes |
| 7 | Shortcuts | Keyframe context menu shows **Alt+K** (labelled "Show variable speed animation" in that menu). Shortcut list panel did not open from the toolbar icon, so the full keyframe shortcut list is unconfirmed. | Alt+K toggle, Alt+J prev, Alt+L next. | Alt+K matches; J/L unconfirmed. |

## Differences and what was done (Phase 2 part 3)

1. **Partly-keyed toggle**: fixed. The section ◆ now fills in the missing keys; only a fully keyed section is cleared.
2. **Group granularity**: mostly a misread on the first pass. Our Transform / Blending / Audio tabs and each clip effect already form one group each, like CapCut's sections. The one gap was the Text tab's `background.*` params, which now get their own "Background" section and ◆.
3. **Per-row ‹ ›**: added beside every property diamond.
4. **Right-click ease menu**: added on timeline keyframes: Ease in / Ease out / Easing / Linear (current one ticked), Show all presets (opens our graph editor), Copy, Paste, Delete.
5. **Keyframe copy/paste**: also a misread on the first pass. Upstream already had it on Ctrl+C / Ctrl+V; it is now in the right-click menu too.

Not observed (blocked or out of scope this pass): CapCut's online ease preset list,
its full shortcut list, mask keyframes, keyframe drag on the timeline.
