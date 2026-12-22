import { buildGaussianBlurPasses } from "@/effects/definitions/blur";
import { layerPass } from "@/effects/definitions/layer-effect";
import { readSrgbColorParam } from "@/effects/definitions/param-utils";
import type { EffectPass, EffectSpace } from "@/effects/types";
import type { CameraState } from "./camera";
import { standardDistance, type Plane } from "./projection";

/** Fills towards one colour. Matches the gradient mode in layer_style.wgsl. */
const TINT_MODE = 3;
const MAX_BLUR = 0.05;
const BLUR_STRENGTH = 0.1;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** Focus blur and fog for a layer, by how far it is from the camera. */
export function lensPasses({
	camera,
	plane,
	canvas,
	space,
}: {
	camera: CameraState;
	plane: Plane;
	canvas: { width: number; height: number };
	space: EffectSpace;
}): EffectPass[][] {
	const away = standardDistance(canvas);
	// Zero for a layer without depth in front of the standard camera.
	const depth = plane.distance - away;
	const { focus, fog } = camera;

	const span = fog.end - fog.start;
	const thickness =
		span > 0 ? clamp01((depth - fog.start) / span) : depth >= fog.start ? 1 : 0;
	const haze = fog.amount * thickness;
	const color = readSrgbColorParam({
		params: { color: fog.color },
		key: "color",
		fallback: [1, 1, 1],
	});

	const unsharp = Math.max(0, Math.abs(depth - focus.depth) - focus.range);
	const sigma = Math.min(
		canvas.height * MAX_BLUR,
		(focus.blur * unsharp * canvas.height * BLUR_STRENGTH) /
			Math.max(away * 0.1, plane.distance),
	);

	return [
		haze > 0
			? [
					layerPass({
						shader: "layer-style",
						mode: TINT_MODE,
						space,
						a: [...color, 0],
						b: [...color, haze],
					}),
				]
			: [],
		buildGaussianBlurPasses({ sigmaX: sigma, sigmaY: sigma }),
	].filter((passes) => passes.length > 0);
}
