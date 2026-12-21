# Phase 3 (audio): CapCut observations and how we match them

Observed in CapCut 9.5 on this computer, through its normal UI only, with a generated test track
(`test-media/beat-120bpm-with-hiss.wav`: 12 s, 120 BPM kick on every beat, snare on every other
beat, a 220 Hz tone and hiss). No CapCut files were opened and no CapCut assets are used.

## What CapCut shows

**Audio clip panel** has three tabs: Basic, Voice changer and Speed. Basic contains:

| Control | CapCut | Notes |
| --- | --- | --- |
| Volume | 0.0 dB, keyframable | |
| Fade in | 0.0 s | |
| Fade out | 0.0 s | |
| Normalize loudness | checkbox (Pro) | "Normalize the loudness of the selected clip or clips to a target level" |
| Enhance voice | checkbox (Pro), opens Intensity (default 75) | |
| Audio translator | Pro, AI | skipped (no AI) |
| Reduce noise | checkbox (Pro), no options | the toolbar button applies it at once |
| Isolate voice | dropdown, "Keep vocal" | AI stem separation; skipped (no AI) |
| Fill channel | dropdown | not built yet |

**Timeline toolbar** for an audio clip: Transcript, Auto mark beats, Normalize loudness, Enhance
voice, Reduce noise, Isolate voice.

**Auto mark beats** is a menu with None, Beats 1 and Beats 2. On the 120 BPM track, Beats 1 put a
marker every 2 s (the first beat of each bar) and Beats 2 put one on every beat (every 0.5 s).
Markers are small squares on the clip's top edge.

## What we built

| CapCut | Ours | Status |
| --- | --- | --- |
| Fade in / Fade out (s) | Fade in / Fade out fields in the audio panel (0 to 10 s), linear ramps, scaled down if they would overlap | same |
| Normalize loudness | switch; measures loudness to ITU-R BS.1770 (K-weighting, gated) and sets the clip to -14 LUFS, peaks kept under -1 dBFS | same idea; CapCut's target level is not shown, -14 LUFS is the common streaming target |
| Enhance voice + Intensity 75 | switch with Intensity 0 to 100 (default 75) shown only when on: light de-noise, low cut, less mud, more presence and air, gentle compression, level kept | same controls; sound is our own design |
| Reduce noise | switch: learns the noise floor from the quietest parts of the clip and gates it out per frequency | same control; no AI |
| Auto mark beats: None / Beats 1 / Beats 2 | toolbar button (music note) with the same three choices; Beats 1 = first beat of each bar, Beats 2 = every beat; small squares on the clip's top edge | same |
| (implied) cuts line up with beats | beat markers are snap points for the playhead, trims and clip moves | extra over what we saw |

The cleanup runs off the main thread (a worker) and its result is cached per source file and
settings, so trimming, moving and replaying reuse it. Playback and export both use the cleaned audio.

### Checked in our editor (browser)
- Auto mark beats on the test track: Beats 2 gave 23 markers at 119.7 BPM, each within 8 ms of the
  true beat; Beats 1 gave markers at 2, 4, 6, 8 and 10 s, matching CapCut's spacing.
- Enhance voice shows Intensity 75 when switched on; Reduce noise and Fade in save on the clip.
- Playback used the cleaned audio (cache key for Enhance voice 75 + Reduce noise).

### Known differences
- The beat at 0.0 s is not marked (the analysis needs a little audio before the first hit).
- Beat snapping and the fade sound were tested in code and unit tests, not by ear or by dragging.
- Fill channel, Voice changer, Audio translator, Isolate voice and Transcript are not built (the last
  three are AI features).
- The DSP is written in TypeScript in a worker, not Rust/WASM as first planned; it is fast enough
  for clip-length audio and keeps the build simpler.
