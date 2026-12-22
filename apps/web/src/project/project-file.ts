import type { MediaAsset, MediaType } from "@/media/types";
import type { SerializedProject } from "@/services/storage/types";
import { readZip, ZipWriter } from "@/utils/zip";

/**
 * A project in one file: a zip with the project itself, its media, and the
 * user's own fonts it needs.
 */
export const PROJECT_FILE_EXTENSION = ".customcap";

const APP = "custom-cap";
const FORMAT_VERSION = 1;
const MANIFEST = "project.json";
const MEDIA_TYPES: readonly MediaType[] = ["image", "video", "audio"];
/** Older projects have no version number to go by. */
const OLDEST_VERSION = 2;

type StoredMedia = Omit<MediaAsset, "file" | "url"> & {
	path: string;
	fileName: string;
	mimeType: string;
	lastModified: number;
};

interface Manifest {
	app: typeof APP;
	formatVersion: number;
	project: SerializedProject;
	media: StoredMedia[];
	fonts: Array<{ path: string; fileName: string }>;
}

export interface ProjectFileContents {
	/** As it was saved, which can be in an older project format. */
	project: SerializedProject;
	media: MediaAsset[];
	fonts: Array<{ name: string; data: Blob }>;
}

export async function writeProjectFile({
	project,
	media,
	fonts,
}: {
	project: SerializedProject;
	media: MediaAsset[];
	fonts: Array<{ fileName: string; data: ArrayBuffer }>;
}): Promise<Blob> {
	// Names inside are numbered: the real ones can clash or be odd.
	const storedMedia = media.map(({ file, url: _url, ...asset }, index) => ({
		...asset,
		path: `media/${index + 1}${extensionOf(asset.name)}`,
		fileName: file.name,
		mimeType: file.type,
		lastModified: file.lastModified,
	}));
	const storedFonts = fonts.map(({ fileName }, index) => ({
		path: `fonts/${index + 1}${extensionOf(fileName)}`,
		fileName,
	}));
	const manifest: Manifest = {
		app: APP,
		formatVersion: FORMAT_VERSION,
		project,
		media: storedMedia,
		fonts: storedFonts,
	};
	const zip = new ZipWriter();
	await zip.add({
		name: MANIFEST,
		data: new Blob([JSON.stringify(manifest)], { type: "application/json" }),
	});
	for (const [index, { path }] of storedMedia.entries()) {
		await zip.add({ name: path, data: media[index].file });
	}
	for (const [index, { path }] of storedFonts.entries()) {
		await zip.add({ name: path, data: new Blob([fonts[index].data]) });
	}
	return zip.finish();
}

const NOT_A_PROJECT = "This is not a Custom Cap project file";

/** These files come from other people, so nothing in them is taken on trust. */
export async function readProjectFile({
	file,
	currentVersion,
}: {
	file: Blob;
	currentVersion: number;
}): Promise<ProjectFileContents> {
	const entries = await readZip(file).catch((error) => {
		throw new Error(NOT_A_PROJECT, { cause: error });
	});
	const manifestEntry = entries.get(MANIFEST);
	if (!manifestEntry) throw new Error(NOT_A_PROJECT);
	const text = await (await manifestEntry.read()).text();
	const manifest = parseManifest(text);
	const { version } = manifest.project;
	if (
		manifest.formatVersion > FORMAT_VERSION ||
		(typeof version === "number" && version > currentVersion)
	) {
		throw new Error("This project was made with a newer version of the app");
	}
	if (typeof version !== "number" || version < OLDEST_VERSION) {
		throw new Error(NOT_A_PROJECT);
	}

	const read = async (path: string) => {
		const entry = entries.get(path);
		if (!entry) throw new Error("The project file is missing some of its media");
		return entry.read();
	};
	const media: MediaAsset[] = [];
	for (const item of manifest.media) {
		const { path, fileName, mimeType, lastModified, ...asset } = item;
		media.push({
			...asset,
			thumbnailUrl: onlyPicture(asset.thumbnailUrl),
			file: new File([await read(path)], fileName, {
				type: mimeType,
				lastModified,
			}),
		});
	}
	const fonts: ProjectFileContents["fonts"] = [];
	for (const { path, fileName } of manifest.fonts) {
		fonts.push({ name: fileName, data: await read(path) });
	}
	const { project } = manifest;
	return {
		project: {
			...project,
			metadata: {
				...project.metadata,
				thumbnail: onlyPicture(project.metadata.thumbnail),
			},
		},
		media,
		fonts,
	};
}

function parseManifest(text: string): Manifest {
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch {
		throw new Error(NOT_A_PROJECT);
	}
	if (
		!isRecord(value) ||
		value.app !== APP ||
		typeof value.formatVersion !== "number" ||
		!isRecord(value.project) ||
		!isRecord(value.project.metadata) ||
		typeof value.project.metadata.name !== "string" ||
		!Array.isArray(value.project.scenes) ||
		!Array.isArray(value.media) ||
		!Array.isArray(value.fonts) ||
		!value.media.every(isStoredMedia) ||
		!value.fonts.every(
			(font) =>
				isRecord(font) &&
				typeof font.path === "string" &&
				typeof font.fileName === "string",
		)
	) {
		throw new Error(NOT_A_PROJECT);
	}
	return value as unknown as Manifest;
}

function isStoredMedia(value: unknown): boolean {
	return (
		isRecord(value) &&
		// It becomes the name of a stored file.
		typeof value.id === "string" &&
		/^[\w-]{1,100}$/.test(value.id) &&
		["name", "path", "fileName", "mimeType"].every(
			(key) => typeof value[key] === "string",
		) &&
		typeof value.lastModified === "number" &&
		MEDIA_TYPES.includes(value.type as MediaType)
	);
}

/** Whether a loaded project has everything the editor counts on. */
export function isUsableProject(project: unknown): boolean {
	if (!isRecord(project) || !isRecord(project.settings)) return false;
	const { canvasSize, fps, background } = project.settings;
	return (
		isRecord(canvasSize) &&
		isPositive(canvasSize.width) &&
		isPositive(canvasSize.height) &&
		isRecord(fps) &&
		isPositive(fps.numerator) &&
		isPositive(fps.denominator) &&
		isRecord(background) &&
		Array.isArray(project.scenes) &&
		project.scenes.length > 0 &&
		project.scenes.every(
			(scene) =>
				isRecord(scene) &&
				typeof scene.id === "string" &&
				areTracks(scene.tracks),
		)
	);
}

function areTracks(tracks: unknown): boolean {
	return (
		isRecord(tracks) &&
		Array.isArray(tracks.overlay) &&
		Array.isArray(tracks.audio) &&
		[...tracks.overlay, tracks.main, ...tracks.audio].every(
			(track) =>
				isRecord(track) &&
				typeof track.id === "string" &&
				Array.isArray(track.elements) &&
				track.elements.every(
					(element) =>
						isRecord(element) &&
						typeof element.id === "string" &&
						typeof element.type === "string" &&
						Number.isFinite(element.startTime) &&
						Number.isFinite(element.duration) &&
						isRecord(element.params) &&
						(!isRecord(element.group) || areTracks(element.group.tracks)),
				),
		)
	);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const isPositive = (value: unknown) =>
	typeof value === "number" && Number.isFinite(value) && value > 0;

/** Keeps pictures that are part of the file, not addresses of ones elsewhere. */
const onlyPicture = (url: unknown): string | undefined =>
	typeof url === "string" && url.startsWith("data:image/") ? url : undefined;

const extensionOf = (name: string) => /\.[a-z0-9]{1,8}$/i.exec(name)?.[0] ?? "";
