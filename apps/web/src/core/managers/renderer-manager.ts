import type { EditorCore } from "@/core";
import type { RootNode } from "@/services/renderer/nodes/root-node";
import {
	getExportFileExtension,
	getExportMimeType,
	isVideoFormat,
	type ExportOptions,
	type ExportResult,
} from "@/export";
import {
	exportGif,
	exportPngSequence,
	FrameReader,
} from "@/services/renderer/image-exporter";
import { SceneExporter } from "@/services/renderer/scene-exporter";
import { buildScene } from "@/services/renderer/scene-builder";
import { createTimelineAudioBuffer } from "@/media/audio";
import { calculateTotalDuration } from "@/timeline";
import { formatTimecode } from "opencut-wasm";
import { customFonts } from "@/fonts/custom-fonts";
import type { TBackground } from "@/project/types";
import { wasmCompositor } from "@/services/renderer/compositor/wasm-compositor";
import { downloadBlob, toFileName } from "@/utils/browser";
import type { MediaTime } from "@/wasm";

type SnapshotResult =
	| { success: true; blob: Blob; filename: string }
	| { success: false; error: string };

const NO_BACKGROUND: TBackground = { type: "color", color: "transparent" };

export class RendererManager {
	private renderTree: RootNode | null = null;
	private previewVersion = 0;
	private _isDegraded = false;
	private listeners = new Set<() => void>();

	constructor(private editor: EditorCore) {
		customFonts.subscribe(() => {
			wasmCompositor.forgetTextures();
			this.redrawPreview();
		});
	}

	/** Changes when the preview has to draw again though nothing was edited. */
	getPreviewVersion(): number {
		return this.previewVersion;
	}

	/** The preview and exports share a canvas, so what is on it can be stale. */
	redrawPreview(): void {
		this.previewVersion++;
		this.notify();
	}

	get isDegraded(): boolean {
		return this._isDegraded;
	}

	setDegraded(degraded: boolean): void {
		if (this._isDegraded === degraded) return;
		this._isDegraded = degraded;
		this.notify();
	}

	setRenderTree({ renderTree }: { renderTree: RootNode | null }): void {
		this.renderTree = renderTree;
		this.notify();
	}

	getRenderTree(): RootNode | null {
		return this.renderTree;
	}

	async saveSnapshot(): Promise<{ success: boolean; error?: string }> {
		const snapshot = await this.createSnapshot();
		if (!snapshot.success) {
			return snapshot;
		}

		downloadBlob({ blob: snapshot.blob, filename: snapshot.filename });
		return { success: true };
	}

	async copySnapshot(): Promise<{ success: boolean; error?: string }> {
		if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
			return {
				success: false,
				error: "Clipboard image copy is not supported in this browser",
			};
		}

		const snapshot = await this.createSnapshot();
		if (!snapshot.success) {
			return snapshot;
		}

		try {
			await navigator.clipboard.write([
				new ClipboardItem({
					[snapshot.blob.type || "image/png"]: snapshot.blob,
				}),
			]);
			return { success: true };
		} catch (error) {
			console.error("Copy snapshot failed:", error);
			return {
				success: false,
				error: error instanceof Error ? error.message : "Unknown error",
			};
		}
	}

	/** Draws one frame as a PNG: the one at the playhead unless a time is given. */
	async createSnapshot({
		time = this.editor.playback.getCurrentTime(),
		shortSide,
		transparent,
	}: Pick<ExportOptions, "shortSide" | "transparent"> & {
		time?: MediaTime;
	} = {}): Promise<SnapshotResult> {
		try {
			const activeProject = this.editor.project.getActive();

			if (!activeProject) {
				return { success: false, error: "No project or scene to capture" };
			}

			const duration = this.editor.timeline.getTotalDuration();
			if (duration === 0) {
				return { success: false, error: "Project is empty" };
			}

			const { canvasSize, fps, background } = activeProject.settings;
			// Not the preview's scene: that one also shows nulls.
			const renderTree = buildScene({
				tracks: this.editor.scenes.getActiveScene().tracks,
				mediaAssets: this.editor.media.getAssets(),
				duration,
				canvasSize,
				background: transparent ? NO_BACKGROUND : background,
			});
			const renderTime = Math.min(
				time,
				this.editor.timeline.getLastFrameTime(),
			);

			const reader = new FrameReader({
				width: canvasSize.width,
				height: canvasSize.height,
				fps,
				shortSide,
				transparent,
			});
			const blob = await reader.readPng({ node: renderTree, time: renderTime });

			const timecode = formatTimecode({ time: renderTime, rate: fps })!.replace(/:/g, "-");
			const safeName = toFileName({
				name: activeProject.metadata.name,
				fallback: "snapshot",
			});
			const filename = `${safeName}-${timecode}.png`;

			return { success: true, blob, filename };
		} catch (error) {
			console.error("Snapshot capture failed:", error);
			return {
				success: false,
				error: error instanceof Error ? error.message : "Unknown error",
			};
		} finally {
			this.redrawPreview();
		}
	}

	async exportProject({
		options,
		onProgress,
		onCancel,
	}: {
		options: ExportOptions;
		onProgress?: ({ progress }: { progress: number }) => void;
		onCancel?: () => boolean;
	}): Promise<ExportResult> {
		const { format, quality, fps, shortSide, transparent } = options;
		const includeAudio = options.includeAudio && isVideoFormat(format);

		try {
			if (format === "png") {
				return await this.createSnapshot({ shortSide, transparent });
			}

			// Always the whole scene, also while a group is open.
			const { tracks } = this.editor.scenes.getRootScene();
			const mediaAssets = this.editor.media.getAssets();
			const activeProject = this.editor.project.getActive();

			if (!activeProject) {
				return { success: false, error: "No active project" };
			}

			const duration = calculateTotalDuration({ tracks });
			if (duration === 0) {
				return { success: false, error: "Project is empty" };
			}

			const exportFps = fps ?? activeProject.settings.fps;
			const canvasSize = activeProject.settings.canvasSize;

			let audioBuffer: AudioBuffer | null = null;
			if (includeAudio) {
				onProgress?.({ progress: 0.05 });
				audioBuffer = await createTimelineAudioBuffer({
					tracks,
					mediaAssets,
					duration,
				});
			}

			const scene = buildScene({
				tracks,
				mediaAssets,
				duration,
				canvasSize,
				background: transparent
					? NO_BACKGROUND
					: activeProject.settings.background,
			});
			const filename = `${toFileName({
				name: activeProject.metadata.name,
				fallback: "project",
			})}${getExportFileExtension({ format })}`;

			if (!isVideoFormat(format)) {
				const params = {
					...canvasSize,
					node: scene,
					fps: exportFps,
					shortSide,
					transparent,
					onProgress: (progress: number) => onProgress?.({ progress }),
					isCancelled: () => onCancel?.() ?? false,
				};
				const blob =
					format === "gif"
						? await exportGif({ ...params, loop: options.loop })
						: await exportPngSequence(params);
				return blob
					? { success: true, blob, filename }
					: { success: false, cancelled: true };
			}

			const exporter = new SceneExporter({
				width: canvasSize.width,
				height: canvasSize.height,
				fps: exportFps,
				format,
				quality,
				shouldIncludeAudio: !!includeAudio,
				audioBuffer: audioBuffer || undefined,
			});

			exporter.on("progress", (progress) => {
				const adjustedProgress = includeAudio
					? 0.05 + progress * 0.95
					: progress;
				onProgress?.({ progress: adjustedProgress });
			});

			let cancelled = false;
			const checkCancel = () => {
				if (onCancel?.()) {
					cancelled = true;
					exporter.cancel();
				}
			};

			const cancelInterval = setInterval(checkCancel, 100);

			try {
				const buffer = await exporter.export({ rootNode: scene });
				clearInterval(cancelInterval);

				if (cancelled) {
					return { success: false, cancelled: true };
				}

				if (!buffer) {
					return { success: false, error: "Export failed to produce buffer" };
				}

				return {
					success: true,
					blob: new Blob([buffer], { type: getExportMimeType({ format }) }),
					filename,
				};
			} finally {
				clearInterval(cancelInterval);
			}
		} catch (error) {
			console.error("Export failed:", error);
			return {
				success: false,
				error: error instanceof Error ? error.message : "Unknown export error",
			};
		} finally {
			this.redrawPreview();
		}
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private notify(): void {
		this.listeners.forEach((fn) => {
			fn();
		});
	}
}
