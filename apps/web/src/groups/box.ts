import type { MediaAsset } from "@/media/types";
import { getElementBounds, type ElementBounds } from "@/preview/element-bounds";
import { createStage } from "@/scene3d/camera";
import { worldTransformAt } from "@/linking/resolve";
import type { SceneTracks, TimelineElement } from "@/timeline";
import type { GroupBox } from "./types";

interface Size {
	width: number;
	height: number;
}

function cornersOf({ cx, cy, width, height, rotation }: ElementBounds) {
	const angle = (rotation * Math.PI) / 180;
	const x =
		(Math.abs(width * Math.cos(angle)) + Math.abs(height * Math.sin(angle))) / 2;
	const y =
		(Math.abs(width * Math.sin(angle)) + Math.abs(height * Math.cos(angle))) / 2;
	return { left: cx - x, right: cx + x, top: cy - y, bottom: cy + y };
}

/**
 * The part of the canvas that layers cover, each measured halfway through its
 * own time, so the answer doesn't depend on where the playhead is.
 */
export function measureLayers({
	tracks,
	mediaAssets,
	canvas,
}: {
	tracks: SceneTracks;
	mediaAssets: MediaAsset[];
	canvas: Size;
}): GroupBox {
	const whole = { x: 0, y: 0, width: canvas.width, height: canvas.height };
	const media = new Map(mediaAssets.map((asset) => [asset.id, asset]));
	const areas = [...tracks.overlay, tracks.main].flatMap((track) =>
		track.hidden
			? []
			: (track.elements as TimelineElement[]).flatMap((element) => {
					const localTime = Math.floor(element.duration / 2);
					const time = element.startTime + localTime;
					const stage = createStage({ tracks, time, canvas });
					const bounds = getElementBounds({
						element,
						canvasSize: canvas,
						mediaAsset: "mediaId" in element ? media.get(element.mediaId) : null,
						localTime,
						transform: stage.place(
							element,
							worldTransformAt({ element, time, index: stage.index }),
						),
					});
					return bounds ? [cornersOf(bounds)] : [];
				}),
	);
	if (areas.length === 0) return whole;

	// Only what is on the canvas ends up in the group's picture.
	const left = Math.max(0, Math.min(...areas.map((area) => area.left)));
	const top = Math.max(0, Math.min(...areas.map((area) => area.top)));
	const right = Math.min(canvas.width, Math.max(...areas.map((area) => area.right)));
	const bottom = Math.min(canvas.height, Math.max(...areas.map((area) => area.bottom)));
	if (right - left < 1 || bottom - top < 1) return whole;
	return {
		x: (left + right - canvas.width) / 2,
		y: (top + bottom - canvas.height) / 2,
		width: right - left,
		height: bottom - top,
	};
}
