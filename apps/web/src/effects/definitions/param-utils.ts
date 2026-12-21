import { converter, parse } from "culori";
import type { ParamValues } from "@/params";

const toRgb = converter("rgb");

/** Reads a numeric param, accepting numbers or numeric strings. */
export function readNumberParam({
	params,
	key,
	fallback = 0,
}: {
	params: ParamValues;
	key: string;
	fallback?: number;
}): number {
	const raw = params[key];
	const value = typeof raw === "number" ? raw : Number.parseFloat(String(raw));
	return Number.isFinite(value) ? value : fallback;
}

/** Converts a slider value in [-100, 100] (or [0, 100]) to [-1, 1] (or [0, 1]). */
export function readUnitParam({
	params,
	key,
}: {
	params: ParamValues;
	key: string;
}): number {
	return Math.max(-1, Math.min(1, readNumberParam({ params, key }) / 100));
}

/** Parses a colour param to sRGB components in [0, 1]. Falls back to `fallback`. */
export function readSrgbColorParam({
	params,
	key,
	fallback,
}: {
	params: ParamValues;
	key: string;
	fallback: [number, number, number];
}): [number, number, number] {
	const parsed = parse(String(params[key] ?? ""));
	const rgb = parsed ? toRgb(parsed) : null;
	if (!rgb) return fallback;
	return [rgb.r ?? 0, rgb.g ?? 0, rgb.b ?? 0];
}
