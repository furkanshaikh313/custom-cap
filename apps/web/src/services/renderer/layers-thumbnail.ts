import { visibleBounds } from "@/export/image";
import { allTracks } from "@/groups/tree";
import type { MediaAsset } from "@/media/types";
import type { SceneTracks } from "@/timeline";
import type { FrameRate } from "opencut-wasm";
import { FrameReader } from "./image-exporter";
import { buildScene } from "./scene-builder";

const DRAW_SIDE = 360;
const LONGEST_SIDE = 240;
const MARGIN = 4;

/**
 * A small see-through picture of some layers on their own, cropped to what
 * there is to see. Undefined when that is nothing, as with sounds.
 */
export async function renderLayersThumbnail({
	tracks,
	media,
	duration,
	canvasSize,
	fps,
}: {
	tracks: SceneTracks;
	media: MediaAsset[];
	duration: number;
	canvasSize: { width: number; height: number };
	fps: FrameRate;
}): Promise<string | undefined> {
	if (allTracks(tracks).every(({ type, elements }) => type === "audio" || !elements.length)) {
		return undefined;
	}
	const node = buildScene({
		tracks,
		mediaAssets: media,
		duration,
		canvasSize,
		background: { type: "color", color: "transparent" },
	});
	const reader = new FrameReader({
		...canvasSize,
		fps,
		shortSide: DRAW_SIDE,
		transparent: true,
	});
	// The middle is the likeliest place for everything to be on screen.
	const picture = await reader.read({ node, time: Math.floor(duration / 2) });
	const bounds = visibleBounds({
		rgba: picture.data,
		width: picture.width,
	});
	if (!bounds) return undefined;

	const left = Math.max(0, bounds.left - MARGIN);
	const top = Math.max(0, bounds.top - MARGIN);
	const width = Math.min(picture.width, bounds.left + bounds.width + MARGIN) - left;
	const height = Math.min(picture.height, bounds.top + bounds.height + MARGIN) - top;
	const source = new OffscreenCanvas(width, height);
	source.getContext("2d")?.putImageData(picture, -left, -top);
	const scale = Math.min(1, LONGEST_SIDE / Math.max(width, height));
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(width * scale));
	canvas.height = Math.max(1, Math.round(height * scale));
	canvas.getContext("2d")?.drawImage(source, 0, 0, canvas.width, canvas.height);
	return canvas.toDataURL("image/png");
}
