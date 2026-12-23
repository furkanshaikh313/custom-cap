import { z } from "zod";
import { isGroup } from "@/groups/tree";
import { leaveGroup, openGroup, openGroupPath } from "@/groups/navigation";
import { groupSelection, ungroupSelection } from "@/groups/commands";
import { getBookmarkAtTime } from "@/timeline/bookmarks/utils";
import { canTrackBeHidden, canTrackHaveAudio } from "@/timeline";
import { CommandError, defineCommand } from "../command";
import {
	answerWith,
	answerWithOne,
	describeElementFully,
	describeProject,
	describeTracks,
} from "../describe";
import { findElement, findElements, findTrack } from "../lookup";
import { readSetting } from "../settings";
import { seconds, toFrame, toSeconds, toTicks } from "../time";

const none = z.strictObject({});
const elementIds = z.array(z.string()).min(1);

export const timelineCommands = [
	defineCommand({
		name: "timeline.get",
		description:
			"The timeline that is open: its tracks from top to bottom with the elements on them, and its bookmarks. Times are in seconds. Higher tracks are drawn over lower ones.",
		params: z.strictObject({
			insideGroups: z
				.boolean()
				.default(false)
				.describe("Also list what is inside groups"),
		}),
		run: ({ editor }, { insideGroups }) => {
			const scene = editor.scenes.getActiveScene();
			return {
				project: describeProject(editor),
				tracks: describeTracks({ tracks: scene.tracks, isDeep: insideGroups }),
				bookmarks: scene.bookmarks.map(({ time, duration, ...bookmark }) => ({
					time: toSeconds(time),
					...(duration ? { duration: toSeconds(duration) } : {}),
					...bookmark,
				})),
			};
		},
	}),
	defineCommand({
		name: "elements.get",
		description:
			"Everything about elements: all settings, effects, mask, speed, beats and keyframes.",
		params: z.strictObject({ elements: elementIds }),
		run: ({ editor }, { elements }) => ({
			elements: findElements({ editor, ids: elements }).map(
				({ element, track }) => ({
					...describeElementFully(element),
					track: track.id,
				}),
			),
		}),
	}),
	defineCommand({
		name: "tracks.update",
		description: "Hides or mutes a track.",
		params: z.strictObject({
			track: z.string(),
			hidden: z.boolean().optional(),
			muted: z.boolean().optional(),
		}),
		run: ({ editor }, { track: trackId, hidden, muted }) => {
			const track = findTrack({ editor, id: trackId });
			if (hidden !== undefined) {
				if (!canTrackBeHidden(track)) {
					throw new CommandError("Audio tracks can't be hidden. Mute it instead.");
				}
				if (track.hidden !== hidden) {
					editor.timeline.toggleTrackVisibility({ trackId });
				}
			}
			if (muted !== undefined) {
				if (!canTrackHaveAudio(track)) {
					throw new CommandError(`A ${track.type} track has no sound`);
				}
				if (track.muted !== muted) editor.timeline.toggleTrackMute({ trackId });
			}
			return { track: trackId };
		},
	}),
	defineCommand({
		name: "tracks.delete",
		description: "Deletes a track with everything on it.",
		params: z.strictObject({ track: z.string() }),
		run: ({ editor }, { track }) => {
			findTrack({ editor, id: track });
			if (editor.scenes.getActiveScene().tracks.main.id === track) {
				throw new CommandError("The main track can't be deleted");
			}
			editor.timeline.removeTrack({ trackId: track });
			return { deleted: track };
		},
	}),
	defineCommand({
		name: "groups.create",
		description:
			"Puts elements into a group that acts as one element. Parts that stick out of the shared time stay where they are.",
		params: z.strictObject({ elements: elementIds }),
		run: ({ editor }, { elements }) => {
			const found = findElements({ editor, ids: elements });
			if (found.every(({ element }) => element.type === "audio")) {
				throw new CommandError("A group needs something you can see");
			}
			editor.selection.setSelectedElements({
				elements: found.map(({ ref }) => ref),
			});
			groupSelection({ editor });
			const [ref] = editor.selection.getSelectedElements();
			const group = ref && findElement({ editor, id: ref.elementId });
			if (!group || !isGroup(group.element)) {
				throw new CommandError("These elements can't be grouped");
			}
			return answerWithOne({ editor, id: group.element.id });
		},
	}),
	defineCommand({
		name: "groups.ungroup",
		description:
			"Takes a group apart. The group's own effects, mask, opacity and keyframes are lost.",
		params: z.strictObject({ group: z.string() }),
		run: ({ editor }, { group }) => {
			const { ref, element } = findElement({ editor, id: group });
			if (!isGroup(element)) throw new CommandError(`"${group}" isn't a group`);
			editor.selection.setSelectedElements({ elements: [ref] });
			ungroupSelection({ editor });
			return answerWith({
				editor,
				ids: editor.selection
					.getSelectedElements()
					.map(({ elementId }) => elementId),
			});
		},
	}),
	defineCommand({
		name: "groups.open",
		description:
			"Opens the timeline inside a group. Every command then works in there, with times counted from the group's own start. The user sees it open too.",
		params: z.strictObject({ group: z.string() }),
		run: ({ editor }, { group }) => {
			const { element } = findElement({ editor, id: group });
			if (!isGroup(element)) throw new CommandError(`"${group}" isn't a group`);
			openGroup({ editor, elementId: group });
			return { openGroups: editor.scenes.getGroupPath() };
		},
	}),
	defineCommand({
		name: "groups.leave",
		description: "Goes back to the timeline around the open group.",
		params: z.strictObject({
			all: z.boolean().default(false).describe("Leave every open group"),
		}),
		run: ({ editor }, { all }) => {
			if (all) openGroupPath({ editor, path: [] });
			else leaveGroup({ editor });
			return { openGroups: editor.scenes.getGroupPath() };
		},
	}),
	defineCommand({
		name: "scenes.list",
		description: "The project's scenes. Each has a timeline of its own.",
		params: none,
		run: ({ editor }) => ({
			scenes: editor.scenes.getScenes().map(({ id, name, isMain }) => ({
				id,
				name,
				isMain,
				isOpen: id === editor.scenes.getRootScene().id,
			})),
		}),
	}),
	defineCommand({
		name: "scenes.create",
		description: "Adds a scene. Doesn't open it.",
		params: z.strictObject({ name: z.string().trim().min(1) }),
		run: async ({ editor }, { name }) => ({
			scene: await editor.scenes.createScene({ name, isMain: false }),
		}),
	}),
	defineCommand({
		name: "scenes.open",
		description: "Shows another scene's timeline.",
		params: z.strictObject({ scene: z.string() }),
		isStandalone: true,
		run: async ({ editor }, { scene }) => {
			await editor.scenes.switchToScene({ sceneId: scene });
			return { scene };
		},
	}),
	defineCommand({
		name: "scenes.rename",
		description: "Renames a scene.",
		params: z.strictObject({
			scene: z.string(),
			name: z.string().trim().min(1),
		}),
		run: async ({ editor }, { scene, name }) => {
			if (!editor.scenes.getScenes().some(({ id }) => id === scene)) {
				throw new CommandError(`There is no scene "${scene}"`);
			}
			await editor.scenes.renameScene({ sceneId: scene, name });
			return { scene };
		},
	}),
	defineCommand({
		name: "scenes.delete",
		description: "Deletes a scene. The main one has to stay.",
		params: z.strictObject({ scene: z.string() }),
		run: async ({ editor }, { scene }) => {
			await editor.scenes.deleteScene({ sceneId: scene });
			return { deleted: scene };
		},
	}),
	defineCommand({
		name: "bookmarks.set",
		description:
			"Adds a bookmark to the timeline, or changes the one at that time.",
		params: z.strictObject({
			time: seconds,
			note: z.string().optional(),
			color: z.string().optional(),
			duration: seconds.optional(),
		}),
		run: async ({ editor }, { time, note, color, duration }) => {
			if (editor.scenes.getGroupPath().length > 0) {
				throw new CommandError("Groups have no bookmarks. Use groups.leave first.");
			}
			const frame = toFrame({ editor, value: time });
			if (!editor.scenes.getBookmarkAtTime({ time: frame })) {
				await editor.scenes.toggleBookmark({ time: frame });
			}
			const updates = {
				...(note !== undefined ? { note } : {}),
				...(color !== undefined
					? {
							color: String(
								readSetting({
									setting: {
										key: "color",
										label: "Color",
										type: "color",
										default: "#ffffff",
									},
									value: color,
								}),
							),
						}
					: {}),
				...(duration !== undefined ? { duration: toTicks(duration) } : {}),
			};
			if (Object.keys(updates).length > 0) {
				await editor.scenes.updateBookmark({ time: frame, updates });
			}
			return { time: toSeconds(frame) };
		},
	}),
	defineCommand({
		name: "bookmarks.remove",
		description: "Removes the bookmark at a time.",
		params: z.strictObject({ time: seconds }),
		run: async ({ editor }, { time }) => {
			const frame = toFrame({ editor, value: time });
			const { bookmarks } = editor.scenes.getActiveScene();
			if (!getBookmarkAtTime({ bookmarks, frameTime: frame })) {
				throw new CommandError(`There is no bookmark at ${time} s`);
			}
			await editor.scenes.removeBookmark({ time: frame });
			return { time: toSeconds(frame) };
		},
	}),
	defineCommand({
		name: "selection.set",
		description:
			"Selects elements, which shows them to the user and opens their settings. An empty list selects nothing.",
		params: z.strictObject({ elements: z.array(z.string()) }),
		run: ({ editor }, { elements }) => {
			const found = findElements({ editor, ids: elements });
			if (found.length === 0) editor.selection.clearSelection();
			else {
				editor.selection.setSelectedElements({
					elements: found.map(({ ref }) => ref),
				});
			}
			return { selected: elements };
		},
	}),
	defineCommand({
		name: "playback.seek",
		description: "Moves the playhead.",
		params: z.strictObject({ time: seconds }),
		run: ({ editor }, { time }) => {
			editor.playback.seek({ time: toFrame({ editor, value: time }) });
			return { playhead: toSeconds(editor.playback.getCurrentTime()) };
		},
	}),
	defineCommand({
		name: "playback.play",
		description: "Starts playing in the user's preview.",
		params: none,
		run: ({ editor }) => {
			editor.playback.play();
			return { isPlaying: editor.playback.getIsPlaying() };
		},
	}),
	defineCommand({
		name: "playback.pause",
		description: "Stops playing.",
		params: none,
		run: ({ editor }) => {
			editor.playback.pause();
			return { playhead: toSeconds(editor.playback.getCurrentTime()) };
		},
	}),
	defineCommand({
		name: "history.undo",
		description:
			"Takes back the last change, whoever made it. The history is shared with the user.",
		params: z.strictObject({ steps: z.number().int().min(1).max(100).default(1) }),
		isStandalone: true,
		run: ({ editor }, { steps }) => {
			let undone = 0;
			while (undone < steps && editor.command.canUndo()) {
				editor.command.undo();
				undone++;
			}
			return { undone, canUndo: editor.command.canUndo() };
		},
	}),
	defineCommand({
		name: "history.redo",
		description: "Brings back what was undone last.",
		params: z.strictObject({ steps: z.number().int().min(1).max(100).default(1) }),
		isStandalone: true,
		run: ({ editor }, { steps }) => {
			let redone = 0;
			while (redone < steps && editor.command.canRedo()) {
				editor.command.redo();
				redone++;
			}
			return { redone, canRedo: editor.command.canRedo() };
		},
	}),
];
