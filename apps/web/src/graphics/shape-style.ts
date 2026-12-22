import type { ParamDefinition, ParamValues } from "@/params";
import { STROKE_ALIGN_PARAM, type GraphicStrokeAlign } from "./definitions/shared";
import { traceOutline, trimOutline, type Outline } from "./outline";
import { applyAlignedStroke } from "./stroke";
import type { GraphicRenderContext } from "./types";

/** How the inside of a shape is painted. */
export const FILL_PARAMS: ParamDefinition[] = [
	{
		key: "fillType",
		label: "Fill type",
		type: "select",
		default: "solid",
		options: [
			{ value: "solid", label: "Solid" },
			{ value: "linear", label: "Linear gradient" },
			{ value: "radial", label: "Radial gradient" },
			{ value: "none", label: "None" },
		],
	},
	{
		key: "fill",
		label: "Fill",
		type: "color",
		default: "#ffffff",
		dependencies: [{ param: "fillType", equals: ["solid", "linear", "radial"] }],
	},
	{
		key: "fillEnd",
		label: "Second color",
		type: "color",
		default: "#3b82f6",
		dependencies: [{ param: "fillType", equals: ["linear", "radial"] }],
	},
	{
		key: "fillAngle",
		label: "Gradient angle",
		type: "number",
		default: 90,
		min: -360,
		max: 360,
		step: 1,
		dependencies: [{ param: "fillType", equals: "linear" }],
	},
	{
		key: "fillMiddle",
		label: "Gradient middle",
		type: "number",
		default: 50,
		min: 1,
		max: 99,
		step: 1,
		dependencies: [{ param: "fillType", equals: ["linear", "radial"] }],
	},
];

const strokeNumber = (
	key: string,
	label: string,
	fallback: number,
	min: number,
	max: number,
): ParamDefinition => ({
	key,
	label,
	type: "number",
	default: fallback,
	min,
	max,
	step: 1,
	group: "stroke",
});

export const STROKE_PARAMS: ParamDefinition[] = [
	{
		key: "stroke",
		label: "Color",
		type: "color",
		default: "#000000",
		group: "stroke",
	},
	{
		key: "strokeWidth",
		label: "Width",
		type: "number",
		default: 0,
		min: 0,
		max: 64,
		step: 1,
		shortLabel: "W",
		group: "stroke",
	},
	STROKE_ALIGN_PARAM,
	// Keyframe these from 0 to 100 and the line draws itself.
	strokeNumber("lineStart", "Line start", 0, 0, 100),
	strokeNumber("lineEnd", "Line end", 100, 0, 100),
	strokeNumber("lineOffset", "Line offset", 0, -1000, 1000),
	strokeNumber("dash", "Dash length", 0, 0, 200),
	strokeNumber("gap", "Dash gap", 10, 0, 200),
	{
		key: "lineCap",
		label: "Line ends",
		type: "select",
		default: "round",
		group: "stroke",
		options: [
			{ value: "round", label: "Round" },
			{ value: "butt", label: "Flat" },
		],
	},
];

/** Space a centred stroke needs so it isn't cut off at the edge of the shape's box. */
export function strokeInset(params: ParamValues): number {
	return (params.strokeAlign ?? "center") === "center"
		? Math.max(0, Number(params.strokeWidth ?? 0)) / 2
		: 0;
}

function createFillStyle({
	ctx,
	params,
	width,
	height,
}: Omit<GraphicRenderContext, "params"> & {
	params: ParamValues;
}): string | CanvasGradient {
	const start = String(params.fill ?? "#ffffff");
	const type = params.fillType ?? "solid";
	if (type !== "linear" && type !== "radial") return start;

	const x = width / 2;
	const y = height / 2;
	let gradient: CanvasGradient;
	if (type === "radial") {
		gradient = ctx.createRadialGradient(x, y, 0, x, y, Math.max(1, Math.max(x, y)));
	} else {
		const angle = (Number(params.fillAngle ?? 90) * Math.PI) / 180;
		const cos = Math.cos(angle);
		const sin = Math.sin(angle);
		// Long enough that both colours are reached in the corners.
		const reach = Math.abs(cos) * x + Math.abs(sin) * y;
		gradient = ctx.createLinearGradient(
			x - cos * reach,
			y - sin * reach,
			x + cos * reach,
			y + sin * reach,
		);
	}
	const end = String(params.fillEnd ?? "#3b82f6");
	const middle = Math.max(0.01, Math.min(0.99, Number(params.fillMiddle ?? 50) / 100));
	gradient.addColorStop(0, start);
	gradient.addColorStop(middle, `color-mix(in srgb, ${start}, ${end})`);
	gradient.addColorStop(1, end);
	return gradient;
}

/** Fills and strokes an outline with the shared fill and stroke settings. */
export function paintShape({
	ctx,
	params,
	width,
	height,
	outline,
}: GraphicRenderContext & { outline: Outline }): void {
	const path = traceOutline([outline]);
	if ((params.fillType ?? "solid") !== "none") {
		ctx.fillStyle = createFillStyle({ ctx, params, width, height });
		ctx.fill(path);
	}

	const strokeWidth = Math.max(0, Number(params.strokeWidth ?? 0));
	if (strokeWidth <= 0) return;
	const drawn = trimOutline({
		outline,
		start: Number(params.lineStart ?? 0) / 100,
		end: Number(params.lineEnd ?? 100) / 100,
		offset: Number(params.lineOffset ?? 0) / 100,
	});
	if (drawn.length === 0) return;
	const dash = Math.max(0, Number(params.dash ?? 0));
	applyAlignedStroke({
		ctx,
		path: drawn[0] === outline ? path : traceOutline(drawn),
		shape: path,
		strokeWidth,
		// An open line has no inside to align to.
		strokeAlign: outline.closed
			? ((params.strokeAlign ?? "center") as GraphicStrokeAlign)
			: "center",
		strokeColor: String(params.stroke ?? "#000000"),
		lineCap: params.lineCap === "butt" ? "butt" : "round",
		dash: dash > 0 ? [dash, Math.max(0, Number(params.gap ?? 10))] : [],
	});
}
