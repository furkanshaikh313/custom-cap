import type { FrameRate } from "opencut-wasm";
import { EXPORT_MIME_TYPES } from "./mime-types";

export const EXPORT_QUALITY_VALUES = [
	"low",
	"medium",
	"high",
	"very_high",
] as const;

export const EXPORT_FORMAT_VALUES = [
	"mp4",
	"webm",
	"gif",
	"png-sequence",
	"png",
] as const;

export type ExportFormat = (typeof EXPORT_FORMAT_VALUES)[number];
export type VideoFormat = Extract<ExportFormat, "mp4" | "webm">;
export type ExportQuality = (typeof EXPORT_QUALITY_VALUES)[number];

export interface ExportOptions {
	format: ExportFormat;
	quality: ExportQuality;
	fps?: FrameRate;
	includeAudio?: boolean;
	/** GIF and PNG: the shorter side in pixels. Left out, the project's own size. */
	shortSide?: number;
	/** GIF and PNG: leave out the background. */
	transparent?: boolean;
	/** GIF: start again at the end. */
	loop?: boolean;
}

export interface ExportResult {
	success: boolean;
	blob?: Blob;
	filename?: string;
	error?: string;
	cancelled?: boolean;
}

export interface ExportState {
	isExporting: boolean;
	progress: number;
	result: ExportResult | null;
}

export function isVideoFormat(format: ExportFormat): format is VideoFormat {
	return format === "mp4" || format === "webm";
}

export function getExportMimeType({
	format,
}: {
	format: ExportFormat;
}): string {
	return EXPORT_MIME_TYPES[format];
}

export function getExportFileExtension({
	format,
}: {
	format: ExportFormat;
}): string {
	return format === "png-sequence" ? ".zip" : `.${format}`;
}
