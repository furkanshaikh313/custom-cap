import { describe, expect, test } from "bun:test";
import type { MediaAsset } from "@/media/types";
import type { SerializedProject } from "@/services/storage/types";
import { ZipWriter } from "@/utils/zip";
import {
	isUsableProject,
	readProjectFile,
	writeProjectFile,
} from "../project-file";

const element = { id: "e", type: "image", startTime: 0, duration: 5, params: {} };
const tracks = (elements: unknown[]) => ({
	overlay: [],
	main: { id: "m", elements },
	audio: [],
});
const project = {
	metadata: { id: "p", name: "My film", thumbnail: "data:image/png;base64,AA" },
	scenes: [{ id: "s", tracks: tracks([element]) }],
	settings: {
		canvasSize: { width: 100, height: 50 },
		fps: { numerator: 30, denominator: 1 },
		background: { type: "color", color: "#000" },
	},
	version: 31,
} as unknown as SerializedProject;
const media: MediaAsset[] = ["one", "two"].map((id) => ({
	id,
	name: "same name.png",
	type: "image",
	width: 4,
	url: "blob:x",
	file: new File([id], "same name.png", { type: "image/png", lastModified: 7 }),
}));

const rebuild = async (change: (manifest: Record<string, any>) => void) => {
	const manifest = { app: "custom-cap", formatVersion: 1, project: structuredClone(project), media: [], fonts: [] };
	change(manifest);
	const zip = new ZipWriter();
	await zip.add({ name: "project.json", data: new Blob([JSON.stringify(manifest)]) });
	return zip.finish();
};
const open = (file: Blob) => readProjectFile({ file, currentVersion: 31 });

describe("project files", () => {
	test("come back with the same project, media and fonts", async () => {
		const fonts = [
			{ fileName: "Mine.ttf", data: new TextEncoder().encode("font").buffer as ArrayBuffer },
		];
		const contents = await open(await writeProjectFile({ project, media, fonts }));
		expect(contents.project).toEqual(project);
		expect(contents.media.map(({ id }) => id)).toEqual(["one", "two"]);
		const [{ file, width, url }] = contents.media;
		expect(await file.text()).toBe("one");
		expect([file.name, file.type, file.lastModified, width, url]).toEqual([
			"same name.png", "image/png", 7, 4, undefined,
		]);
		expect(contents.fonts[0].name).toBe("Mine.ttf");
		expect(await contents.fonts[0].data.text()).toBe("font");
	});

	test("turn away other files, newer projects and missing media", async () => {
		await expect(open(new Blob(["hello"]))).rejects.toThrow("not a Custom Cap");
		await expect(open(await rebuild((m) => { m.app = "other"; }))).rejects.toThrow("not a Custom Cap");
		await expect(open(await rebuild((m) => { m.project.version = 32; }))).rejects.toThrow("newer");
		await expect(open(await rebuild((m) => { m.formatVersion = 2; }))).rejects.toThrow("newer");
		const item = { id: "one", name: "a", type: "image", path: "media/1", fileName: "a", mimeType: "", lastModified: 0 };
		await expect(open(await rebuild((m) => { m.media = [item]; }))).rejects.toThrow("missing");
		await expect(open(await rebuild((m) => { m.media = [{ ...item, id: "../x" }]; }))).rejects.toThrow("not a Custom Cap");
	});

	test("don't bring in pictures from elsewhere", async () => {
		const contents = await open(
			await rebuild((m) => { m.project.metadata.thumbnail = "https://example.com/a.png"; }),
		);
		expect(contents.project.metadata.thumbnail).toBeUndefined();
	});
});

test("isUsableProject spots projects the editor would choke on", () => {
	const usable = (change: (value: any) => void) => {
		const copy = structuredClone(project);
		change(copy);
		return isUsableProject(copy);
	};
	expect(usable(() => {})).toBe(true);
	expect(usable((p) => { p.scenes = []; })).toBe(false);
	expect(usable((p) => { p.settings.canvasSize.width = 0; })).toBe(false);
	expect(usable((p) => { p.scenes[0].tracks.main.elements[0].params = null; })).toBe(false);
	expect(usable((p) => { p.scenes[0].tracks.main.elements[0].group = { tracks: {} }; })).toBe(false);
});
