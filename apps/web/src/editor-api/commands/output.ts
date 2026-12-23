import { z } from "zod";
import { EXPORT_QUALITY_VALUES } from "@/export";
import { floatToFrameRate } from "@/fps/utils";
import { CommandError, defineCommand, FileAnswer } from "../command";
import { seconds, toFrame } from "../time";

const picture = {
	shortSide: z
		.number()
		.int()
		.min(16)
		.max(4320)
		.optional()
		.describe("The shorter side in pixels, for a smaller picture"),
	transparent: z.boolean().default(false).describe("Leave out the background"),
};

export const outputCommands = [
	defineCommand({
		name: "frame.get",
		description:
			"Answers with a PNG of how the open timeline looks at a time. Doesn't move the playhead. Use it to check an edit.",
		params: z.strictObject({
			time: seconds.optional().describe("Seconds. Left out, at the playhead"),
			...picture,
		}),
		isStandalone: true,
		run: async ({ editor }, { time, ...options }) => {
			const frame = await editor.renderer.createSnapshot({
				...options,
				...(time !== undefined ? { time: toFrame({ editor, value: time }) } : {}),
			});
			if (!frame.success) throw new CommandError(frame.error);
			return new FileAnswer(frame.blob, frame.filename);
		},
	}),
	defineCommand({
		name: "project.export",
		description:
			"Renders the open scene and answers with the file. png-sequence gives a zip. shortSide, transparent and loop are for GIFs and PNGs.",
		params: z.strictObject({
			format: z.enum(["mp4", "webm", "gif", "png-sequence"]).default("mp4"),
			quality: z.enum(EXPORT_QUALITY_VALUES).default("high"),
			fps: z.number().min(1).max(240).optional(),
			audio: z.boolean().default(true),
			...picture,
			loop: z.boolean().default(true),
		}),
		isStandalone: true,
		run: async ({ editor, signal }, { fps, audio, ...options }) => {
			const isVideo = options.format === "mp4" || options.format === "webm";
			if (isVideo && (options.shortSide || options.transparent)) {
				throw new CommandError(
					"shortSide and transparent are only for GIFs and PNGs. Videos have the project's size, which project.update changes.",
				);
			}
			if (editor.project.getExportState().isExporting) {
				throw new CommandError("Another export is still running");
			}
			const cancel = () => editor.project.cancelExport();
			signal.addEventListener("abort", cancel);
			try {
				const result = await editor.project.export({
					options: {
						...options,
						includeAudio: audio,
						...(fps ? { fps: floatToFrameRate(fps) } : {}),
					},
				});
				if (!result.success || !result.blob) {
					throw new CommandError(
						result.cancelled
							? "The export was cancelled"
							: (result.error ?? "The export failed"),
					);
				}
				return new FileAnswer(result.blob, result.filename ?? "export");
			} finally {
				signal.removeEventListener("abort", cancel);
				editor.project.clearExportState();
			}
		},
	}),
];
