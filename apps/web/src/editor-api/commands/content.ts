import { z } from "zod";
import { setBeatMode } from "@/audio-tools/mark-beats";
import { customFonts } from "@/fonts/custom-fonts";
import {
	buildLibraryClip,
	collectProjectCredits,
	fetchPage,
} from "@/library/audio/store";
import type { LibraryAudioItem } from "@/library/audio/types";
import { processMediaAssets } from "@/media/processing";
import { insertSavedElement, saveElements } from "@/saved-elements/actions";
import { savedElements } from "@/saved-elements/library";
import { searchStickers } from "@/stickers";
import { STICKER_CATEGORIES } from "@/stickers/categories";
import type { StickerCategory } from "@/stickers/types";
import { insertCaptionChunksAsTextTrack } from "@/subtitles/insert";
import { parseSubtitleFile } from "@/subtitles/parse";
import type { SubtitleCue } from "@/subtitles/types";
import { applyTemplate } from "@/templates/apply";
import { TEMPLATES } from "@/templates/catalog";
import { canElementHaveAudio } from "@/timeline";
import type { EditorCore } from "@/core";
import { CommandError, defineCommand } from "../command";
import { answerWith, answerWithOne, describeMedia, describeElementFully } from "../describe";
import {
	findElement,
	findElements,
	findMedia,
	findTrack,
	openTracks,
	pickById,
} from "../lookup";
import { seconds, toFrame, toSeconds } from "../time";
import { insert } from "./elements";

const none = z.strictObject({});

/** Only tracks that were found can be added, so commands can't make the editor load any address. */
const foundAudio = new Map<string, LibraryAudioItem>();

function addCaptions({
	editor,
	captions,
}: {
	editor: EditorCore;
	captions: SubtitleCue[];
}) {
	const track = insertCaptionChunksAsTextTrack({ editor, captions });
	if (!track) throw new CommandError("There are no captions in this");
	return {
		track,
		...answerWith({
			editor,
			ids: findTrack({ editor, id: track }).elements.map(({ id }) => id),
		}),
	};
}

const elementIdsOf = (editor: EditorCore) =>
	openTracks(editor).flatMap((track) => track.elements.map(({ id }) => id));

async function findSaved(id: string) {
	await savedElements.load();
	return pickById({
		items: savedElements.getAll(),
		id,
		getId: (item) => item.id,
		what: "saved element",
		listedBy: "saved.list",
	});
}

export const contentCommands = [
	defineCommand({
		name: "media.list",
		description: "The videos, images and sounds imported into the project.",
		params: none,
		run: ({ editor }) => ({ media: editor.media.getAssets().map(describeMedia) }),
	}),
	defineCommand({
		name: "media.import",
		description:
			"Imports a video, image or sound file into the project. Doesn't put it on the timeline, and undo doesn't remove it.",
		params: none,
		takesFile: true,
		isStandalone: true,
		run: async ({ editor, file }) => {
			const projectId = editor.project.getActive().metadata.id;
			const [processed] = await processMediaAssets({ files: [file as File] });
			if (!processed) {
				throw new CommandError("This isn't a video, image or sound the editor can read");
			}
			if (editor.project.getActiveOrNull()?.metadata.id !== projectId) {
				throw new CommandError("Another project was opened during the import");
			}
			const asset = await editor.media.addMediaAsset({
				projectId,
				asset: processed,
			});
			if (!asset) throw new CommandError("There isn't enough storage for this file");
			return { media: describeMedia(asset) };
		},
	}),
	defineCommand({
		name: "media.remove",
		description:
			"Removes media from the project, with everything on the timeline that uses it.",
		params: z.strictObject({ media: z.array(z.string()).min(1) }),
		run: ({ editor }, { media }) => {
			for (const id of media) findMedia({ editor, id });
			editor.media.removeMediaAssets({
				projectId: editor.project.getActive().metadata.id,
				ids: media,
			});
			return { removed: media };
		},
	}),
	defineCommand({
		name: "audio.search",
		description:
			"Searches the free music and sound effects library. audio.add adds what it finds.",
		params: z.strictObject({
			query: z.string().trim().min(1),
			kind: z.enum(["music", "sfx"]).default("music"),
			page: z.number().int().min(1).max(50).default(1),
		}),
		run: async (_context, { query, kind, page }) => {
			const { items, hasMore } = await fetchPage(kind, query, page);
			for (const item of items) foundAudio.set(item.id, { ...item, kind });
			return {
				hasMore,
				items: items.map((item) => ({
					id: item.id,
					title: item.title,
					creator: item.creator,
					duration: item.durationSeconds,
					license: item.license,
					tags: item.tags,
				})),
			};
		},
	}),
	defineCommand({
		name: "audio.add",
		description: "Puts a track found with audio.search on the timeline.",
		params: z.strictObject({
			id: z.string(),
			start: seconds.optional().describe("Seconds. Left out, at the playhead"),
			track: z.string().optional(),
		}),
		run: async ({ editor }, { id, start, track }) => {
			const item = foundAudio.get(id);
			if (!item) throw new CommandError("Find the track with audio.search first");
			const element = await buildLibraryClip({
				item,
				startTime:
					start === undefined
						? editor.playback.getCurrentTime()
						: toFrame({ editor, value: start }),
			});
			return insert({ editor, element, track });
		},
	}),
	defineCommand({
		name: "audio.credits",
		description:
			"The credits that the licenses of the project's library music and sounds ask for.",
		params: none,
		run: ({ editor }) => ({
			credits: collectProjectCredits(editor.scenes.getRootScene().tracks),
		}),
	}),
	defineCommand({
		name: "audio.markBeats",
		description:
			"Finds the beats in a video or sound and marks them: the first of each bar, every one, or none.",
		params: z.strictObject({
			element: z.string(),
			mark: z.enum(["bars", "beats", "none"]).default("beats"),
		}),
		run: async ({ editor }, { element: id, mark }) => {
			const { ref, element } = findElement({ editor, id });
			if (!canElementHaveAudio(element)) {
				throw new CommandError(`"${element.name}" has no sound`);
			}
			await setBeatMode({
				editor,
				trackId: ref.trackId,
				element,
				mode: ({ bars: "beats1", beats: "beats2", none: "none" } as const)[mark],
			});
			return {
				element: describeElementFully(findElement({ editor, id }).element),
			};
		},
	}),
	defineCommand({
		name: "audio.detach",
		description:
			"Takes a video's sound out into an element of its own, or puts it back when it is out already.",
		params: z.strictObject({ element: z.string() }),
		run: ({ editor }, { element: id }) => {
			const { ref, element } = findElement({ editor, id });
			if (element.type !== "video") {
				throw new CommandError("Only a video's sound can be detached");
			}
			const before = new Set(elementIdsOf(editor));
			editor.timeline.toggleSourceAudioSeparation(ref);
			return {
				...answerWithOne({ editor, id }),
				added: elementIdsOf(editor).filter((item) => !before.has(item)),
			};
		},
	}),
	defineCommand({
		name: "captions.add",
		description: "Adds captions on a text track of their own.",
		params: z.strictObject({
			captions: z
				.array(
					z.strictObject({
						text: z.string().min(1),
						start: seconds,
						duration: z.number().positive(),
					}),
				)
				.min(1),
		}),
		run: ({ editor }, { captions }) =>
			addCaptions({
				editor,
				captions: captions.map(({ text, start, duration }) => ({
					text,
					startTime: start,
					duration,
				})),
			}),
	}),
	defineCommand({
		name: "captions.import",
		description: "Adds the captions in a subtitle file (.srt or .ass).",
		params: none,
		takesFile: true,
		isStandalone: true,
		run: async ({ editor, file }) => {
			const { captions, warnings } = parseSubtitleFile({
				fileName: (file as File).name,
				input: await (file as File).text(),
			});
			return { ...addCaptions({ editor, captions }), warnings };
		},
	}),
	defineCommand({
		name: "stickers.search",
		description:
			"Finds stickers for elements.addSticker. Emoji and flags are found by name.",
		params: z.strictObject({
			query: z.string(),
			category: z
				.enum(Object.keys(STICKER_CATEGORIES) as [StickerCategory])
				.default("all"),
			limit: z.number().int().min(1).max(200).default(30),
		}),
		run: async (_context, params) => {
			const { items, hasMore } = await searchStickers(params);
			return { hasMore, items: items.map(({ id, name }) => ({ id, name })) };
		},
	}),
	defineCommand({
		name: "templates.apply",
		description:
			'Adds a template at the end of the main track, filled with the project\'s media. catalog.list with kind "templates" lists them.',
		params: z.strictObject({
			template: z.string(),
			media: z
				.array(z.string().nullable())
				.min(1)
				.describe("Media ids for the template's slots, in order. null leaves one out"),
			texts: z
				.array(z.string().nullable())
				.default([])
				.describe("Replaces the template's texts, in order. null keeps one"),
		}),
		run: async ({ editor }, params) => {
			const template = pickById({
				items: TEMPLATES,
				id: params.template,
				getId: ({ id }) => id,
				what: "template",
				listedBy: 'catalog.list with kind "templates"',
			});
			const media = params.media.map((id) => {
				if (id === null) return null;
				const asset = findMedia({ editor, id });
				if (asset.type === "audio") {
					throw new CommandError(`"${asset.name}" is a sound. Templates take videos and images.`);
				}
				return { kind: "asset" as const, asset };
			});
			if (media.length > template.slots.length) {
				throw new CommandError(`This template has ${template.slots.length} slots`);
			}
			const before = new Set(elementIdsOf(editor));
			const { shortSlots } = await applyTemplate({
				editor,
				template,
				choices: template.slots.map((_slot, index) => media[index] ?? null),
				textOverrides: params.texts.map((text) => text ?? undefined),
			});
			return {
				...answerWith({
					editor,
					ids: elementIdsOf(editor).filter((id) => !before.has(id)),
				}),
				/** Their video is shorter than the slot. */
				shortSlots,
			};
		},
	}),
	defineCommand({
		name: "saved.list",
		description: "Elements the user saved for use in any project.",
		params: none,
		run: async () => {
			await savedElements.load();
			return {
				saved: savedElements.getAll().map(({ id, name, duration }) => ({
					id,
					name,
					duration: toSeconds(duration),
				})),
			};
		},
	}),
	defineCommand({
		name: "saved.add",
		description: "Saves elements for use in any project. Undo doesn't remove them.",
		params: z.strictObject({
			elements: z.array(z.string()).min(1),
			name: z.string().trim().min(1).optional(),
		}),
		isStandalone: true,
		run: async ({ editor }, { elements, name }) => {
			await savedElements.load();
			const before = new Set(savedElements.getAll().map(({ id }) => id));
			await saveElements({
				editor,
				elements: findElements({ editor, ids: elements }).map(({ ref }) => ref),
			});
			const saved = savedElements.getAll().find(({ id }) => !before.has(id));
			if (!saved) throw new CommandError("These elements couldn't be saved");
			if (name) await savedElements.rename({ id: saved.id, name });
			return { saved: { id: saved.id, name: name ?? saved.name } };
		},
	}),
	defineCommand({
		name: "saved.insert",
		description: "Puts a saved element on the timeline. Moves the playhead there.",
		params: z.strictObject({ id: z.string(), start: seconds.optional() }),
		run: async ({ editor }, { id, start }) => {
			const saved = await findSaved(id);
			if (start !== undefined) {
				editor.playback.seek({ time: toFrame({ editor, value: start }) });
			}
			const before = new Set(elementIdsOf(editor));
			await insertSavedElement({ editor, saved });
			const added = elementIdsOf(editor).filter((item) => !before.has(item));
			if (added.length === 0) throw new CommandError("This couldn't be added");
			return answerWith({ editor, ids: added });
		},
	}),
	defineCommand({
		name: "saved.rename",
		description: "Renames a saved element.",
		params: z.strictObject({ id: z.string(), name: z.string().trim().min(1) }),
		isStandalone: true,
		run: async (_context, { id, name }) => {
			await findSaved(id);
			await savedElements.rename({ id, name });
			return { saved: { id, name } };
		},
	}),
	defineCommand({
		name: "saved.delete",
		description:
			"Deletes a saved element. Undo doesn't bring it back, so its exact name has to be given too.",
		params: z.strictObject({ id: z.string(), name: z.string() }),
		isStandalone: true,
		run: async (_context, { id, name }) => {
			const saved = await findSaved(id);
			if (saved.name !== name) {
				throw new CommandError(`That saved element is called "${saved.name}"`);
			}
			await savedElements.remove({ id });
			return { deleted: id };
		},
	}),
	defineCommand({
		name: "fonts.import",
		description:
			"Adds a font file (.ttf, .otf, .woff or .woff2) for use in any project.",
		params: none,
		takesFile: true,
		isGlobal: true,
		isStandalone: true,
		run: async ({ file }) => {
			const { families, failed } = await customFonts.import({
				files: [{ name: (file as File).name, data: file as File }],
			});
			if (failed.length > 0) throw new CommandError(failed[0].reason);
			return { families };
		},
	}),
];
