# Phase 4: library and templates, compared with CapCut

CapCut 9.5.0 on this computer was used through its UI only (no install files opened). Its online
libraries (Templates, Music, Stickers, Text templates) all showed "No internet connection" or
"Network error" during the check, although the machine itself was online. So the comparison covers
CapCut's panel layout and flows, not the content of its catalogues. Nothing from CapCut (assets,
names or artwork) is used: every template, style and category below is our own, and library media
comes from openly licensed sources.

## What CapCut shows

| Panel | CapCut sections |
|---|---|
| Audio | Import, Yours, Music, Sound effects, Copyright; "Search songs or artists" |
| Text | Add text (Default text), Yours, Text effects, Text template, Auto captions, Local captions |
| Stickers | Yours, Stickers, Shapes, GIPHY; search box |
| Templates (editor tab) | Favorites, Templates |
| Home → Templates | Category chips and template cards (showed "Network error") |

## What we built

### Audio library (Audio tab)
- Top tabs **Music / Sound effects / Yours / Copyright**, the same order as CapCut.
- Search ("Search songs or artists") plus category chips. Music: Vlog, Travel, Chill, Happy, Lo-fi,
  Cinematic, Electronic, Hip hop, Rock, Piano, Romantic, Sad. Sound effects: Transitions, Funny,
  Applause, Laugh, Notification, Click, Camera, Magic, Impact, Pop, Nature, Typing.
- Rows have preview (play/pause), favourite (heart, kept as "Yours") and + to add at the playhead.
- Source: Openverse (CC0, CC BY, Public Domain Mark only; Jamendo music, Freesound effects). Each
  added clip keeps its credit (title, creator, licence, link). **Copyright** lists the credits for
  the project and has "Copy credits" for the video description. CC BY needs that attribution.
- Openverse lets anonymous clients make only a small number of requests a day. When that runs out
  the panel says so. Setting `OPENVERSE_CLIENT_ID` / `OPENVERSE_CLIENT_SECRET` (a free Openverse
  app) raises the limit.

### Stickers
- New **Emoji** category: about 1,770 emoji in 11 sections (Trending, Love, Celebrate, Smileys,
  People, Animals, Food, Travel, Activities, Objects, Symbols). The images are Google's Noto Emoji
  2D set (Apache 2.0), pinned to a tagged release. Search works by name, by category, or by
  pasting the emoji.
- Emoji start at 35% of the frame. CapCut also drops stickers in small; previously they filled the
  frame.
- Fix: a wrong registration call meant no sticker provider was registered, so the whole Stickers
  panel was empty.
- Not built: animated stickers (we could not confirm a licence for a suitable set) and GIPHY
  (needs a GIPHY API key and their terms).

### Templates (new tab, after Media)
- **Templates / Favorites**, search, and category chips: Vlog, Travel, Birthday, Love, Beat, Promo,
  Slideshow, Intro. 20 original templates in 9:16, 16:9 and 1:1.
- A template is a set of media slots (length, filter, camera move, transition in) plus text slots
  (text, style, position, entrance/exit). Beat templates cut on a 120 BPM grid.
- Opening one shows its shape, length and clip count, then the slots. **Add media** fills empty
  slots in order. Each slot can also be set from the device or from media already in the project,
  and its text can be edited. **Use template** then:
  - imports the files;
  - appends the clips to the main track, scaled to fill the frame, with the filter, keyframed move
    (zoom in/out, pan, pop) and transitions;
  - adds the text with its keyframed animation;
  - on an empty timeline, switches the canvas to the template's shape.
- One undo removes everything the template added and restores the canvas.
- A video shorter than its slot is flagged before and after applying. It ends early rather than
  shifting the later cuts, which keeps beat templates on the beat. CapCut instead asks for a longer
  clip.

### Text styles (Text tab)
- 25 styles in 6 groups (Basic, Bold, Outline, Label, Script, Retro), built only from editor text
  settings and Google Fonts. Tiles preview in the real font; + adds the styled text.
- Text gained **Outline** (colour, width) and **Shadow** (colour, blur, offset X/Y) in the
  Properties panel, drawn in preview and export. Sizes scale with the font size.
- Not built: CapCut's animated "Text template" packs and "Text effects" (word art) catalogue.

## Hands-on test (browser, 2026-12-21)
- Audio: the layout and categories load. This machine had already used up Openverse's anonymous
  daily allowance (HTTP 429, "available in ~24 h"), so the list now shows a clear message.
  Search, preview, add and credits were checked earlier the same day with curl: music "chill"
  returned 20 Jamendo CC BY tracks; sound effects (whoosh, applause, click, laugh) returned short
  CC0/BY clips.
- Emoji: sections show 2 per row; search "cat" gives 14 results; added emoji render in the preview
  and in an MP4 export (images load with CORS, so export works).
- Text styles: "Hype" was added and renders Anton with a pink outline and a shadow in the preview.
- Templates: "Day in my life" was filled with 4 photos and 2 clips (once via file upload, once via
  project media):
  - six clips on the main track at 0 / 2 / 3.5 / 5 / 6.5 / 8 s, each with Film Warm, zoom
    keyframes, cover scale and dissolves;
  - the 1 s clip was flagged in the slot list and in the toast;
  - the edited title "my sunday" appeared in Caveat;
  - the canvas switched 16:9 → 9:16;
  - undo cleared all of it and restored 16:9, and redo restored it;
  - a 10 s MP4 exported.
- Found and fixed during the test: inserting the first clip resized the canvas to the photo
  (1080×1350), overriding the template's shape.
- Unit tests: `src/templates/__tests__/catalog.test.ts` (9 tests). They check that every filter,
  transition and style a template uses exists, slot timing and short clips, cover scale,
  keyframe bounds and text overrides.

## Still different from CapCut
- CapCut's catalogues are huge and online; ours are 20 templates, 25 text styles and about 1,770
  emoji, plus Openverse's audio.
- No template preview video: cards show the palette, the title style and the cut rhythm.
- Templates are not editable as a unit after applying (CapCut's "Edit template" mode). They become
  ordinary clips.
- No GIPHY, animated stickers, word-art text effects or animated text templates.
