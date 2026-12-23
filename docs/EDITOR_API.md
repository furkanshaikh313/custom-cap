# Editor API

Lets programs on this computer, such as an AI assistant, work on the project that is open in the
browser. Every change shows up in the editor as it happens and goes into the same undo history as
the user's own.

## Start

1. Start the app (`bun dev:web`) and open it in a browser.
2. Click the plug button at the top and turn on **Editor API**. It stays on in that browser until it is turned off.
3. In `apps/web`:

```bash
bun scripts/editor.ts                                      # every command with its params
bun scripts/editor.ts timeline.get                         # tracks, elements and their ids
bun scripts/editor.ts media.import --file clip.mp4
bun scripts/editor.ts elements.addText '{"text":"Hello"}'
bun scripts/editor.ts frame.get '{"time":2}' --out frame.png
bun scripts/editor.ts project.export '{"format":"mp4"}' --out video.mp4
```

Params can also come from a file (`@edits.json`) or standard input (`-`), which avoids trouble with
quotes in PowerShell.

`commands.list` is the reference for the commands: it is made from the code that checks them.
`catalog.list` gives what can be used in them: effects, transitions, masks, shapes, text styles,
templates, speed curves, easings, fonts, library audio, and the settings of each kind of element.

## Working together

- Times are in seconds and are rounded to frames. Positions are in pixels from the middle of the picture.
- Read `timeline.get` first. An answer with `"changedSinceLastRequest": true` means that someone
  edited the project in the browser since the last request, so read it again.
- Commands can adjust what they were asked for: a trim stops at the next element, for example. Go by the
  answer, and look at the result with `frame.get`.
- A setting with keyframes is changed with `keyframes.set`. Inside a group, use `groups.open` first.

## Batches

A batch is one undo step. If a call fails, the whole batch is taken back. `$ref` stands for part of an
earlier answer, starting with the number of the call, from 0:

```json
[
  { "command": "elements.addText", "params": { "text": "Hello", "start": 1 } },
  { "command": "keyframes.set", "params": {
    "element": { "$ref": "0.element.id" },
    "keyframes": [
      { "property": "opacity", "time": 0, "value": 0, "easing": "ease-out" },
      { "property": "opacity", "time": 0.5, "value": 1 }
    ] } }
]
```

`bun scripts/editor.ts batch @edits.json` runs it. Most commands about projects, scenes, files, exports and the
undo history can't be part of one; they say so. What the user changes while a batch runs becomes part of its undo step.

## HTTP

The server writes its address and key to `apps/web/.editor-api.json` (not in git) when a tab connects. The key
changes when the server restarts.

| Request | Body |
| --- | --- |
| `GET /api/editor/commands` | |
| `POST /api/editor/commands` | `{"command": "…", "params": {…}}` or `{"batch": [{"command": "…", "params": {…}}]}` |
| `POST /api/editor/upload?command=media.import&name=clip.mp4` | the file; `params` can be added as JSON |

All need `Authorization: Bearer <key>`. Answers are `{"ok": true, "result": …}` or
`{"ok": false, "error": {"message": "…"}}`; `frame.get`, `project.export` and `project.exportFile` answer
with the file itself. Closing the connection cancels an export. Requests run one after another.
One tab is connected at a time: the one that connected last.

## Safety

- It is only there under `next dev`, or with `EDITOR_API=on`, and does nothing until the switch in the editor is on.
- It answers only to requests addressed to this computer, and programs need the key. Websites can't use it.
- `next dev` listens on the whole network. Another device there can't read the key, but a program on it
  could pretend to be the editor's tab and receive the requests. On a network you share, start the app with
  `bun next dev --turbopack -H localhost` in `apps/web`.
- `project.delete` and `saved.delete` can't be undone and ask for the exact name.

## Adding a command

Add a `defineCommand` to a file in `src/editor-api/commands/`. Its description and its zod schema are what
`commands.list` shows. Use the editor's managers, so that it can be undone, and throw a `CommandError`
that says what to do instead.
